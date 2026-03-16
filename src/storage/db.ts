import Database from "better-sqlite3";
import { runMigrations } from "./migrations.js";

let db: Database.Database | null = null;

export function getDb(dbPath: string = "./data/llm-budget-proxy.db"): Database.Database {
  if (db) return db;

  db = new Database(dbPath);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  db.pragma("busy_timeout = 5000");

  runMigrations(db);
  return db;
}

export function closeDb(): void {
  if (db) {
    db.close();
    db = null;
  }
}

export function resetDb(): void {
  db = null;
}
