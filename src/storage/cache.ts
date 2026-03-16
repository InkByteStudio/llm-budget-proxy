import { createHash } from "node:crypto";
import type Database from "better-sqlite3";

export interface CacheEntry {
  id: number;
  request_hash: string;
  model: string;
  response_body: string;
  input_tokens: number;
  output_tokens: number;
  created_at: string;
  expires_at: string;
}

export function computeRequestHash(body: Record<string, unknown>): string {
  const normalized = JSON.stringify(sortKeys(body));
  return createHash("sha256").update(normalized).digest("hex");
}

function sortKeys(obj: unknown): unknown {
  if (obj === null || typeof obj !== "object") return obj;
  if (Array.isArray(obj)) return obj.map(sortKeys);
  const sorted: Record<string, unknown> = {};
  for (const key of Object.keys(obj as Record<string, unknown>).sort()) {
    sorted[key] = sortKeys((obj as Record<string, unknown>)[key]);
  }
  return sorted;
}

export function getCachedResponse(
  db: Database.Database,
  requestHash: string,
): CacheEntry | null {
  const row = db.prepare(`
    SELECT * FROM request_cache
    WHERE request_hash = ? AND expires_at > datetime('now')
  `).get(requestHash) as CacheEntry | undefined;

  return row ?? null;
}

export function setCachedResponse(
  db: Database.Database,
  requestHash: string,
  model: string,
  responseBody: string,
  inputTokens: number,
  outputTokens: number,
  ttlSeconds: number,
): void {
  db.prepare(`
    INSERT OR REPLACE INTO request_cache (request_hash, model, response_body, input_tokens, output_tokens, expires_at)
    VALUES (?, ?, ?, ?, ?, datetime('now', '+' || ? || ' seconds'))
  `).run(requestHash, model, responseBody, inputTokens, outputTokens, ttlSeconds);
}

export function evictExpiredCache(db: Database.Database): number {
  const result = db.prepare("DELETE FROM request_cache WHERE expires_at <= datetime('now')").run();
  return result.changes;
}

export function evictOldestEntries(db: Database.Database, maxEntries: number): number {
  const count = db.prepare("SELECT COUNT(*) as cnt FROM request_cache").get() as { cnt: number };
  if (count.cnt <= maxEntries) return 0;

  const toDelete = count.cnt - maxEntries;
  const result = db.prepare(`
    DELETE FROM request_cache WHERE id IN (
      SELECT id FROM request_cache ORDER BY created_at ASC LIMIT ?
    )
  `).run(toDelete);
  return result.changes;
}
