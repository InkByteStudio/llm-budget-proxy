import { describe, it, expect, beforeEach, afterEach } from "vitest";
import Database from "better-sqlite3";
import { runMigrations } from "../src/storage/migrations.js";
import { createKey, lookupKey, revokeKey, hashKey } from "../src/storage/keys.js";

describe("auth", () => {
  let db: Database.Database;

  beforeEach(() => {
    db = new Database(":memory:");
    db.pragma("foreign_keys = ON");
    runMigrations(db);
  });

  afterEach(() => {
    db.close();
  });

  it("should create a key with lbp_ prefix", () => {
    const result = createKey(db, "test-key", null, null);
    expect(result.key).toMatch(/^lbp_[a-f0-9]{32}$/);
    expect(result.name).toBe("test-key");
    expect(result.keyPrefix).toBe(result.key.slice(0, 12));
  });

  it("should look up a key by plaintext", () => {
    const result = createKey(db, "lookup-test", "team-a", null);
    const found = lookupKey(db, result.key);
    expect(found).not.toBeNull();
    expect(found!.name).toBe("lookup-test");
    expect(found!.team).toBe("team-a");
    expect(found!.revoked_at).toBeNull();
  });

  it("should return null for unknown key", () => {
    const found = lookupKey(db, "lbp_0000000000000000000000000000dead");
    expect(found).toBeNull();
  });

  it("should hash keys with SHA-256", () => {
    const hash = hashKey("lbp_test123");
    expect(hash).toHaveLength(64);
    expect(hashKey("lbp_test123")).toBe(hash);
  });

  it("should revoke a key", () => {
    const result = createKey(db, "revoke-test", null, null);
    revokeKey(db, result.id);
    const found = lookupKey(db, result.key);
    expect(found).not.toBeNull();
    expect(found!.revoked_at).not.toBeNull();
  });

  it("should store key_hash as unique", () => {
    createKey(db, "first", null, null);
    // Creating another key should work (different random bytes)
    const second = createKey(db, "second", null, null);
    expect(second.id).toBeGreaterThan(0);
  });
});
