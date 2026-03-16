import { createHash, randomBytes } from "node:crypto";
import type Database from "better-sqlite3";

export interface KeyRecord {
  id: number;
  name: string;
  key_prefix: string;
  team: string | null;
  budget_id: number | null;
  created_at: string;
  revoked_at: string | null;
}

export interface CreateKeyResult {
  id: number;
  name: string;
  key: string;
  keyPrefix: string;
}

export function hashKey(plaintext: string): string {
  return createHash("sha256").update(plaintext).digest("hex");
}

export function generateKey(): string {
  return `lbp_${randomBytes(16).toString("hex")}`;
}

export function createKey(
  db: Database.Database,
  name: string,
  team: string | null,
  budgetId: number | null,
): CreateKeyResult {
  const key = generateKey();
  const keyHash = hashKey(key);
  const keyPrefix = key.slice(0, 12);

  const stmt = db.prepare(`
    INSERT INTO api_keys (name, key_hash, key_prefix, team, budget_id)
    VALUES (?, ?, ?, ?, ?)
  `);
  const result = stmt.run(name, keyHash, keyPrefix, team, budgetId);

  return {
    id: result.lastInsertRowid as number,
    name,
    key,
    keyPrefix,
  };
}

export function lookupKey(db: Database.Database, plaintext: string): KeyRecord | null {
  const keyHash = hashKey(plaintext);
  const row = db.prepare(`
    SELECT id, name, key_prefix, team, budget_id, created_at, revoked_at
    FROM api_keys
    WHERE key_hash = ?
  `).get(keyHash) as KeyRecord | undefined;

  return row ?? null;
}

export function revokeKey(db: Database.Database, keyId: number): void {
  db.prepare(`
    UPDATE api_keys SET revoked_at = datetime('now') WHERE id = ?
  `).run(keyId);
}

export function listKeys(db: Database.Database): Array<Omit<KeyRecord, "revoked_at"> & { revoked_at: string | null }> {
  return db.prepare(`
    SELECT id, name, key_prefix, team, budget_id, created_at, revoked_at
    FROM api_keys
    ORDER BY created_at DESC
  `).all() as KeyRecord[];
}
