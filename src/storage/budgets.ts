import type Database from "better-sqlite3";

export interface Budget {
  id: number;
  name: string;
  period: "daily" | "monthly";
  limit_dollars: number;
  reset_at: string;
  created_at: string;
}

export interface BudgetStatus {
  budget: Budget;
  consumed_dollars: number;
  remaining_dollars: number;
  percent_used: number;
}

export function createBudget(
  db: Database.Database,
  name: string,
  period: "daily" | "monthly",
  limitDollars: number,
): Budget {
  const resetAt = computeNextReset(period);
  const stmt = db.prepare(`
    INSERT INTO budgets (name, period, limit_dollars, reset_at)
    VALUES (?, ?, ?, ?)
  `);
  const result = stmt.run(name, period, limitDollars, resetAt);

  return {
    id: result.lastInsertRowid as number,
    name,
    period,
    limit_dollars: limitDollars,
    reset_at: resetAt,
    created_at: toSqliteDatetime(new Date()),
  };
}

export function getBudget(db: Database.Database, budgetId: number): Budget | null {
  const row = db.prepare("SELECT * FROM budgets WHERE id = ?").get(budgetId) as Budget | undefined;
  return row ?? null;
}

export function getBudgetStatus(db: Database.Database, budgetId: number): BudgetStatus | null {
  const budget = getBudget(db, budgetId);
  if (!budget) return null;

  maybeResetBudget(db, budget);

  const periodStart = computePeriodStart(budget.period);
  const row = db.prepare(`
    SELECT COALESCE(SUM(cost_dollars), 0) as consumed
    FROM usage_records
    WHERE key_id IN (SELECT id FROM api_keys WHERE budget_id = ?)
      AND created_at >= ?
  `).get(budgetId, periodStart) as { consumed: number };

  const consumed = row.consumed;
  const remaining = Math.max(0, budget.limit_dollars - consumed);
  const percentUsed = budget.limit_dollars > 0 ? (consumed / budget.limit_dollars) * 100 : 0;

  return {
    budget,
    consumed_dollars: consumed,
    remaining_dollars: remaining,
    percent_used: percentUsed,
  };
}

function maybeResetBudget(db: Database.Database, budget: Budget): void {
  const now = new Date();
  const resetAt = new Date(budget.reset_at);

  if (now >= resetAt) {
    const nextReset = computeNextReset(budget.period);
    db.prepare("UPDATE budgets SET reset_at = ? WHERE id = ?").run(nextReset, budget.id);
    budget.reset_at = nextReset;
  }
}

function computePeriodStart(period: "daily" | "monthly"): string {
  const now = new Date();
  if (period === "daily") {
    now.setUTCHours(0, 0, 0, 0);
  } else {
    now.setUTCDate(1);
    now.setUTCHours(0, 0, 0, 0);
  }
  return toSqliteDatetime(now);
}

function computeNextReset(period: "daily" | "monthly"): string {
  const now = new Date();
  if (period === "daily") {
    now.setUTCDate(now.getUTCDate() + 1);
    now.setUTCHours(0, 0, 0, 0);
  } else {
    now.setUTCMonth(now.getUTCMonth() + 1);
    now.setUTCDate(1);
    now.setUTCHours(0, 0, 0, 0);
  }
  return toSqliteDatetime(now);
}

function toSqliteDatetime(date: Date): string {
  return date.toISOString().replace("T", " ").replace(/\.\d{3}Z$/, "");
}
