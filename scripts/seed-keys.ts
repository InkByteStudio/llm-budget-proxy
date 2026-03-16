import { resolve } from "node:path";
import { mkdirSync } from "node:fs";
import { loadConfig } from "../src/config/loader.js";
import { getDb, closeDb } from "../src/storage/db.js";
import { createKey } from "../src/storage/keys.js";
import { createBudget } from "../src/storage/budgets.js";

const config = loadConfig();

const dbDir = resolve(config.database.path, "..");
mkdirSync(dbDir, { recursive: true });
const db = getDb(config.database.path);

const name = process.argv[2] ?? "default";
const team = process.argv[3] ?? null;
const budgetLimit = parseFloat(process.argv[4] ?? String(config.budgets.defaultDaily));

const budget = createBudget(db, `${name}-daily`, "daily", budgetLimit);
const result = createKey(db, name, team, budget.id);

console.log("\n  API Key Created");
console.log("  ═══════════════════════════════════════════");
console.log(`  Name:      ${result.name}`);
console.log(`  Key:       ${result.key}`);
console.log(`  Prefix:    ${result.keyPrefix}`);
console.log(`  Budget:    $${budgetLimit}/day`);
console.log(`  Budget ID: ${budget.id}`);
console.log("\n  ⚠  Save this key now — it will not be shown again.\n");

closeDb();
