import type { FastifyRequest, FastifyReply } from "fastify";
import type Database from "better-sqlite3";
import type { Config } from "../config/schema.js";
import { getBudgetStatus } from "../storage/budgets.js";
import { sendBudgetAlert } from "../alerts/webhook.js";

export interface BudgetCheckResult {
  allowed: boolean;
  downgradeTo?: string;
  remaining?: number;
  percentUsed?: number;
}

export function createBudgetChecker(db: Database.Database, config: Config) {
  return async function budgetCheckerMiddleware(
    request: FastifyRequest,
    reply: FastifyReply,
  ): Promise<void> {
    const keyRecord = request.keyRecord;
    if (!keyRecord || !keyRecord.budget_id) return;

    const status = getBudgetStatus(db, keyRecord.budget_id);
    if (!status) return;

    reply.header("X-Budget-Limit", status.budget.limit_dollars.toFixed(4));
    reply.header("X-Budget-Remaining", status.remaining_dollars.toFixed(4));
    reply.header("X-Budget-Period", status.budget.period);

    const thresholds = [...config.budgets.alertThresholds].sort(
      (a, b) => b.percent - a.percent,
    );

    for (const threshold of thresholds) {
      if (status.percent_used >= threshold.percent) {
        if (threshold.action === "block") {
          fireAlert(config, keyRecord.name, keyRecord.team, status, "budgetExceeded");

          reply.code(402).send({
            error: "budget_exceeded",
            message: `${status.budget.period} budget exhausted`,
            budget: {
              period: status.budget.period,
              limit: status.budget.limit_dollars,
              consumed: status.consumed_dollars,
              remaining: status.remaining_dollars,
            },
          });
          return;
        }

        if (threshold.action === "downgrade" && config.modelDowngrade.enabled) {
          const body = request.body as Record<string, unknown> | undefined;
          const currentModel = body?.model as string | undefined;

          if (currentModel) {
            const rule = config.modelDowngrade.rules.find((r) => r.from === currentModel);
            if (rule) {
              (body as Record<string, unknown>).model = rule.to;
              reply.header("X-Model-Downgraded", "true");
              reply.header("X-Original-Model", currentModel);
            }
          }
        }

        if (threshold.action === "warn") {
          reply.header("X-Budget-Warning", "approaching_limit");
          fireAlert(config, keyRecord.name, keyRecord.team, status, "budgetWarning");
        }

        break;
      }
    }
  };
}

function fireAlert(
  config: Config,
  keyName: string,
  team: string | null,
  status: { budget: { name: string; period: string; limit_dollars: number }; consumed_dollars: number; percent_used: number },
  event: "budgetWarning" | "budgetExceeded",
): void {
  const webhookUrl = config.alerts?.webhookUrl;
  if (!webhookUrl || !config.alerts?.events.includes(event)) return;

  sendBudgetAlert(webhookUrl, {
    event,
    timestamp: new Date().toISOString(),
    keyName,
    team,
    details: {
      budgetName: status.budget.name,
      period: status.budget.period as "daily" | "monthly",
      limitDollars: status.budget.limit_dollars,
      consumedDollars: status.consumed_dollars,
      percentUsed: Math.round(status.percent_used),
    },
  }).catch(() => {});
}
