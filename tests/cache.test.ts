import { describe, it, expect, beforeEach, afterEach } from "vitest";
import Database from "better-sqlite3";
import { runMigrations } from "../src/storage/migrations.js";
import {
  computeRequestHash,
  getCachedResponse,
  setCachedResponse,
  evictExpiredCache,
  evictOldestEntries,
} from "../src/storage/cache.js";

describe("cache", () => {
  let db: Database.Database;

  beforeEach(() => {
    db = new Database(":memory:");
    db.pragma("foreign_keys = ON");
    runMigrations(db);
  });

  afterEach(() => {
    db.close();
  });

  it("should produce consistent hashes for same input", () => {
    const body = { model: "gpt-4o", messages: [{ role: "user", content: "hello" }] };
    const hash1 = computeRequestHash(body);
    const hash2 = computeRequestHash(body);
    expect(hash1).toBe(hash2);
  });

  it("should produce different hashes for different input", () => {
    const hash1 = computeRequestHash({ model: "gpt-4o", messages: [{ role: "user", content: "hello" }] });
    const hash2 = computeRequestHash({ model: "gpt-4o", messages: [{ role: "user", content: "goodbye" }] });
    expect(hash1).not.toBe(hash2);
  });

  it("should normalize key order for hashing", () => {
    const hash1 = computeRequestHash({ model: "gpt-4o", messages: [] });
    const hash2 = computeRequestHash({ messages: [], model: "gpt-4o" });
    expect(hash1).toBe(hash2);
  });

  it("should store and retrieve cached responses", () => {
    const hash = "test-hash-123";
    setCachedResponse(db, hash, "gpt-4o", '{"result":"ok"}', 100, 50, 3600);

    const cached = getCachedResponse(db, hash);
    expect(cached).not.toBeNull();
    expect(cached!.model).toBe("gpt-4o");
    expect(cached!.response_body).toBe('{"result":"ok"}');
    expect(cached!.input_tokens).toBe(100);
    expect(cached!.output_tokens).toBe(50);
  });

  it("should return null for cache miss", () => {
    const cached = getCachedResponse(db, "nonexistent-hash");
    expect(cached).toBeNull();
  });

  it("should not return expired entries", () => {
    const hash = "expired-hash";
    // Insert with TTL of 0 seconds (already expired)
    db.prepare(`
      INSERT INTO request_cache (request_hash, model, response_body, input_tokens, output_tokens, expires_at)
      VALUES (?, ?, ?, ?, ?, datetime('now', '-1 seconds'))
    `).run(hash, "gpt-4o", '{}', 0, 0);

    const cached = getCachedResponse(db, hash);
    expect(cached).toBeNull();
  });

  it("should evict expired entries", () => {
    db.prepare(`
      INSERT INTO request_cache (request_hash, model, response_body, input_tokens, output_tokens, expires_at)
      VALUES (?, ?, ?, ?, ?, datetime('now', '-1 seconds'))
    `).run("old-hash", "gpt-4o", '{}', 0, 0);

    const evicted = evictExpiredCache(db);
    expect(evicted).toBe(1);
  });

  it("should evict oldest entries when over limit", () => {
    for (let i = 0; i < 5; i++) {
      setCachedResponse(db, `hash-${i}`, "gpt-4o", '{}', 0, 0, 3600);
    }

    const evicted = evictOldestEntries(db, 3);
    expect(evicted).toBe(2);

    const count = db.prepare("SELECT COUNT(*) as cnt FROM request_cache").get() as { cnt: number };
    expect(count.cnt).toBe(3);
  });
});
