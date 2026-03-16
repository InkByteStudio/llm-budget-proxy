import { describe, it, expect, beforeEach, afterEach } from "vitest";
import Database from "better-sqlite3";
import { runMigrations } from "../src/storage/migrations.js";
import { createBudget, getBudgetStatus } from "../src/storage/budgets.js";
import { createKey } from "../src/storage/keys.js";
import { insertUsage } from "../src/storage/usage.js";

describe("budget-checker", () => {
  let db: Database.Database;

  beforeEach(() => {
    db = new Database(":memory:");
    db.pragma("foreign_keys = ON");
    runMigrations(db);
  });

  afterEach(() => {
    db.close();
  });

  it("should create a budget with correct fields", () => {
    const budget = createBudget(db, "test-budget", "daily", 10.0);
    expect(budget.name).toBe("test-budget");
    expect(budget.period).toBe("daily");
    expect(budget.limit_dollars).toBe(10.0);
    expect(budget.reset_at).toBeTruthy();
  });

  it("should report zero consumption for new budget", () => {
    const budget = createBudget(db, "empty-budget", "daily", 50.0);
    const status = getBudgetStatus(db, budget.id);
    expect(status).not.toBeNull();
    expect(status!.consumed_dollars).toBe(0);
    expect(status!.remaining_dollars).toBe(50.0);
    expect(status!.percent_used).toBe(0);
  });

  it("should track consumption from usage records", () => {
    const budget = createBudget(db, "usage-budget", "daily", 10.0);
    const key = createKey(db, "test-key", null, budget.id);

    insertUsage(db, {
      keyId: key.id,
      model: "gpt-4o",
      inputTokens: 500,
      outputTokens: 200,
      costDollars: 2.50,
    });

    insertUsage(db, {
      keyId: key.id,
      model: "gpt-4o",
      inputTokens: 300,
      outputTokens: 100,
      costDollars: 1.50,
    });

    const status = getBudgetStatus(db, budget.id);
    expect(status!.consumed_dollars).toBe(4.0);
    expect(status!.remaining_dollars).toBe(6.0);
    expect(status!.percent_used).toBe(40);
  });

  it("should not go below zero remaining", () => {
    const budget = createBudget(db, "over-budget", "daily", 1.0);
    const key = createKey(db, "expensive-key", null, budget.id);

    insertUsage(db, {
      keyId: key.id,
      model: "gpt-4o",
      inputTokens: 5000,
      outputTokens: 5000,
      costDollars: 5.0,
    });

    const status = getBudgetStatus(db, budget.id);
    expect(status!.remaining_dollars).toBe(0);
    expect(status!.percent_used).toBe(500);
  });

  it("should support monthly budgets", () => {
    const budget = createBudget(db, "monthly-budget", "monthly", 100.0);
    expect(budget.period).toBe("monthly");
    const status = getBudgetStatus(db, budget.id);
    expect(status!.budget.period).toBe("monthly");
  });
});
