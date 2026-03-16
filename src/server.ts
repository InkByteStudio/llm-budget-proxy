import Fastify from "fastify";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { loadConfig } from "./config/loader.js";
import { loadPricingManifest } from "./pricing/manifest.js";
import { getDb, closeDb } from "./storage/db.js";
import { createAuthMiddleware } from "./middleware/auth.js";
import { createRateLimiter } from "./middleware/rate-limiter.js";
import { createBudgetChecker } from "./middleware/budget-checker.js";
import { createProxyHandler } from "./proxy/handler.js";
import { registerDashboardRoutes } from "./dashboard/api.js";
import { mkdirSync } from "node:fs";

const __dirname = dirname(fileURLToPath(import.meta.url));

async function main(): Promise<void> {
  const config = loadConfig();
  loadPricingManifest();

  const dbDir = resolve(dirname(config.database.path));
  mkdirSync(dbDir, { recursive: true });
  const db = getDb(config.database.path);

  const app = Fastify({
    logger: true,
    bodyLimit: 10 * 1024 * 1024,
  });

  app.get("/health", async () => ({
    status: "ok",
    uptime: process.uptime(),
    version: "1.0.0",
  }));

  const dashboardHtml = readFileSync(
    resolve(__dirname, "dashboard", "index.html"),
    "utf-8",
  );
  app.get("/dashboard", async (_request, reply) => {
    reply.type("text/html").send(dashboardHtml);
  });

  registerDashboardRoutes(app, db, config);

  const authMiddleware = createAuthMiddleware(db);
  const rateLimiter = createRateLimiter(config);
  const budgetChecker = createBudgetChecker(db, config);
  const proxyHandler = createProxyHandler(db, config);

  app.post("/v1/chat/completions", {
    preHandler: [authMiddleware, rateLimiter, budgetChecker],
  }, proxyHandler);

  const shutdown = async (): Promise<void> => {
    app.log.info("Shutting down gracefully...");
    clearInterval(proxyHandler.cacheEvictionInterval);
    await app.close();
    closeDb();
    process.exit(0);
  };

  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);

  await app.listen({ port: config.server.port, host: config.server.host });
}

main().catch((err) => {
  console.error("Failed to start:", err);
  process.exit(1);
});
