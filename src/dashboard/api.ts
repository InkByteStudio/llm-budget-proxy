import type { FastifyInstance } from "fastify";
import type Database from "better-sqlite3";
import type { Config } from "../config/schema.js";
import { createAdminAuthMiddleware } from "../middleware/auth.js";
import { listKeys, createKey, revokeKey } from "../storage/keys.js";
import { createBudget, getBudgetStatus } from "../storage/budgets.js";
import { queryUsage, getUsageSummary, getUsageTimeSeries } from "../storage/usage.js";

export function registerDashboardRoutes(
  app: FastifyInstance,
  db: Database.Database,
  config: Config,
): void {
  const adminAuth = createAdminAuthMiddleware(config.server.adminKey);

  app.get("/api/usage", { preHandler: adminAuth }, async (request) => {
    const query = request.query as Record<string, string>;
    return queryUsage(db, {
      keyId: query.key_id ? parseInt(query.key_id) : undefined,
      start: query.start,
      end: query.end,
      limit: query.limit ? parseInt(query.limit) : 100,
    });
  });

  app.get("/api/usage/summary", { preHandler: adminAuth }, async (request) => {
    const query = request.query as Record<string, string>;
    const period = (query.period as "daily" | "monthly") ?? "daily";
    return getUsageSummary(db, period);
  });

  app.get("/api/usage/timeseries", { preHandler: adminAuth }, async (request) => {
    const query = request.query as Record<string, string>;
    const granularity = (query.granularity as "hourly" | "daily") ?? "hourly";
    const keyId = query.key_id ? parseInt(query.key_id) : undefined;
    return getUsageTimeSeries(db, granularity, keyId);
  });

  app.get("/api/budgets", { preHandler: adminAuth }, async (request) => {
    const query = request.query as Record<string, string>;
    if (query.budget_id) {
      const status = getBudgetStatus(db, parseInt(query.budget_id));
      return status ?? { error: "budget_not_found" };
    }

    const keys = listKeys(db);
    const budgetStatuses = [];
    const seen = new Set<number>();

    for (const key of keys) {
      if (key.budget_id && !seen.has(key.budget_id)) {
        seen.add(key.budget_id);
        const status = getBudgetStatus(db, key.budget_id);
        if (status) budgetStatuses.push({ ...status, keyName: key.name });
      }
    }
    return budgetStatuses;
  });

  app.get("/api/keys", { preHandler: adminAuth }, async () => {
    return listKeys(db);
  });

  app.post("/api/keys", { preHandler: adminAuth }, async (request) => {
    const body = request.body as { name: string; team?: string; budgetPeriod?: string; budgetLimit?: number };

    if (!body.name) {
      return { error: "name_required" };
    }

    let budgetId: number | null = null;
    if (body.budgetPeriod && body.budgetLimit) {
      const budget = createBudget(
        db,
        `${body.name}-${body.budgetPeriod}`,
        body.budgetPeriod as "daily" | "monthly",
        body.budgetLimit,
      );
      budgetId = budget.id;
    } else {
      const budget = createBudget(
        db,
        `${body.name}-daily`,
        "daily",
        config.budgets.defaultDaily,
      );
      budgetId = budget.id;
    }

    const result = createKey(db, body.name, body.team ?? null, budgetId);

    return {
      id: result.id,
      name: result.name,
      key: result.key,
      keyPrefix: result.keyPrefix,
      budgetId,
      message: "Save this key now — it will not be shown again.",
    };
  });

  app.delete("/api/keys/:id", { preHandler: adminAuth }, async (request) => {
    const params = request.params as { id: string };
    revokeKey(db, parseInt(params.id));
    return { success: true };
  });
}
