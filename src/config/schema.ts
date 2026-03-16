import { z } from "zod";

export const configSchema = z.object({
  server: z.object({
    port: z.number().default(3000),
    host: z.string().default("0.0.0.0"),
    adminKey: z.string().min(1, "ADMIN_API_KEY is required"),
  }),
  provider: z.object({
    name: z.literal("openai"),
    baseUrl: z.string().url().default("https://api.openai.com"),
    apiKey: z.string().min(1, "OPENAI_API_KEY is required"),
  }),
  rateLimits: z.object({
    default: z.object({
      rpm: z.number().positive().default(60),
      tpm: z.number().positive().default(100000),
    }),
    overrides: z.array(z.object({
      keyPattern: z.string(),
      rpm: z.number().positive(),
      tpm: z.number().positive(),
    })).default([]),
  }),
  budgets: z.object({
    defaultDaily: z.number().nonnegative().default(10),
    defaultMonthly: z.number().nonnegative().default(100),
    alertThresholds: z.array(z.object({
      percent: z.number().min(1).max(100),
      action: z.enum(["warn", "downgrade", "block"]),
    })).default([
      { percent: 80, action: "warn" },
      { percent: 100, action: "block" },
    ]),
  }),
  modelDowngrade: z.object({
    enabled: z.boolean().default(false),
    rules: z.array(z.object({
      from: z.string(),
      to: z.string(),
    })).default([]),
  }),
  cache: z.object({
    enabled: z.boolean().default(true),
    defaultTtlSeconds: z.number().positive().default(3600),
    maxEntries: z.number().positive().default(10000),
  }),
  alerts: z.object({
    webhookUrl: z.string().optional(),
    events: z.array(z.enum([
      "budgetWarning", "budgetExceeded", "anomaly",
    ])).default(["budgetWarning", "budgetExceeded"]),
  }).optional(),
  database: z.object({
    path: z.string().default("./data/llm-budget-proxy.db"),
  }),
});

export type Config = z.infer<typeof configSchema>;
