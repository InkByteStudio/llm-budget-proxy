import type Database from "better-sqlite3";

export function runMigrations(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS budgets (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      name          TEXT NOT NULL,
      period        TEXT NOT NULL CHECK (period IN ('daily', 'monthly')),
      limit_dollars REAL NOT NULL,
      reset_at      TEXT NOT NULL,
      created_at    TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS api_keys (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      name          TEXT NOT NULL,
      key_hash      TEXT NOT NULL UNIQUE,
      key_prefix    TEXT NOT NULL,
      team          TEXT,
      budget_id     INTEGER REFERENCES budgets(id),
      created_at    TEXT NOT NULL DEFAULT (datetime('now')),
      revoked_at    TEXT,
      metadata      TEXT
    );

    CREATE TABLE IF NOT EXISTS usage_records (
      id             INTEGER PRIMARY KEY AUTOINCREMENT,
      key_id         INTEGER NOT NULL REFERENCES api_keys(id),
      model          TEXT NOT NULL,
      input_tokens   INTEGER NOT NULL,
      output_tokens  INTEGER NOT NULL,
      cost_dollars   REAL NOT NULL,
      cached         INTEGER NOT NULL DEFAULT 0,
      downgraded     INTEGER NOT NULL DEFAULT 0,
      original_model TEXT,
      latency_ms     INTEGER,
      created_at     TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS request_cache (
      id             INTEGER PRIMARY KEY AUTOINCREMENT,
      request_hash   TEXT NOT NULL UNIQUE,
      model          TEXT NOT NULL,
      response_body  TEXT NOT NULL,
      input_tokens   INTEGER NOT NULL,
      output_tokens  INTEGER NOT NULL,
      created_at     TEXT NOT NULL DEFAULT (datetime('now')),
      expires_at     TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_usage_key_created ON usage_records(key_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_usage_created ON usage_records(created_at);
    CREATE INDEX IF NOT EXISTS idx_cache_hash ON request_cache(request_hash);
    CREATE INDEX IF NOT EXISTS idx_cache_expires ON request_cache(expires_at);
    CREATE INDEX IF NOT EXISTS idx_keys_hash ON api_keys(key_hash);
  `);
}
