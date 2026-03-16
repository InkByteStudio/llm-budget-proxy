import type Database from "better-sqlite3";

export interface UsageRecord {
  id: number;
  key_id: number;
  model: string;
  input_tokens: number;
  output_tokens: number;
  cost_dollars: number;
  cached: number;
  downgraded: number;
  original_model: string | null;
  latency_ms: number | null;
  created_at: string;
}

export interface InsertUsage {
  keyId: number;
  model: string;
  inputTokens: number;
  outputTokens: number;
  costDollars: number;
  cached?: boolean;
  downgraded?: boolean;
  originalModel?: string;
  latencyMs?: number;
}

export function insertUsage(db: Database.Database, usage: InsertUsage): number {
  const stmt = db.prepare(`
    INSERT INTO usage_records (key_id, model, input_tokens, output_tokens, cost_dollars, cached, downgraded, original_model, latency_ms)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const result = stmt.run(
    usage.keyId,
    usage.model,
    usage.inputTokens,
    usage.outputTokens,
    usage.costDollars,
    usage.cached ? 1 : 0,
    usage.downgraded ? 1 : 0,
    usage.originalModel ?? null,
    usage.latencyMs ?? null,
  );
  return result.lastInsertRowid as number;
}

export interface UsageQuery {
  keyId?: number;
  period?: "hourly" | "daily" | "monthly";
  start?: string;
  end?: string;
  limit?: number;
}

export function queryUsage(db: Database.Database, query: UsageQuery): UsageRecord[] {
  const conditions: string[] = [];
  const params: (string | number)[] = [];

  if (query.keyId) {
    conditions.push("key_id = ?");
    params.push(query.keyId);
  }
  if (query.start) {
    conditions.push("created_at >= ?");
    params.push(query.start);
  }
  if (query.end) {
    conditions.push("created_at <= ?");
    params.push(query.end);
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
  const limit = query.limit ?? 1000;

  return db.prepare(`
    SELECT * FROM usage_records ${where} ORDER BY created_at DESC LIMIT ?
  `).all(...params, limit) as UsageRecord[];
}

export interface UsageSummary {
  key_id: number;
  key_name: string;
  total_cost: number;
  total_input_tokens: number;
  total_output_tokens: number;
  request_count: number;
  cached_count: number;
}

export function getUsageSummary(
  db: Database.Database,
  period: "daily" | "monthly",
): UsageSummary[] {
  const d = new Date();
  if (period === "daily") {
    d.setUTCHours(0, 0, 0, 0);
  } else {
    d.setUTCDate(1);
    d.setUTCHours(0, 0, 0, 0);
  }
  const start = d.toISOString().replace("T", " ").replace(/\.\d{3}Z$/, "");

  return db.prepare(`
    SELECT
      u.key_id,
      k.name as key_name,
      COALESCE(SUM(u.cost_dollars), 0) as total_cost,
      COALESCE(SUM(u.input_tokens), 0) as total_input_tokens,
      COALESCE(SUM(u.output_tokens), 0) as total_output_tokens,
      COUNT(*) as request_count,
      COALESCE(SUM(u.cached), 0) as cached_count
    FROM usage_records u
    JOIN api_keys k ON k.id = u.key_id
    WHERE u.created_at >= ?
    GROUP BY u.key_id
    ORDER BY total_cost DESC
  `).all(start) as UsageSummary[];
}

export interface TimeSeriesPoint {
  period: string;
  total_cost: number;
  request_count: number;
}

export function getUsageTimeSeries(
  db: Database.Database,
  granularity: "hourly" | "daily",
  keyId?: number,
): TimeSeriesPoint[] {
  const format = granularity === "hourly" ? "%Y-%m-%dT%H:00:00" : "%Y-%m-%d";
  const lookback = granularity === "hourly" ? "-24 hours" : "-30 days";

  const keyFilter = keyId ? "AND key_id = ?" : "";
  const params: (string | number)[] = [lookback];
  if (keyId) params.push(keyId);

  return db.prepare(`
    SELECT
      strftime('${format}', created_at) as period,
      COALESCE(SUM(cost_dollars), 0) as total_cost,
      COUNT(*) as request_count
    FROM usage_records
    WHERE created_at >= datetime('now', ?) ${keyFilter}
    GROUP BY strftime('${format}', created_at)
    ORDER BY period ASC
  `).all(...params) as TimeSeriesPoint[];
}
