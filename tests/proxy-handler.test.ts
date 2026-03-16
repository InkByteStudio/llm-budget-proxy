import { describe, it, expect, vi } from "vitest";
import { calculateActualCost } from "../src/proxy/cost-estimator.js";
import { computeRequestHash } from "../src/storage/cache.js";
import { loadPricingManifest, resetManifest } from "../src/pricing/manifest.js";
import { resolve } from "node:path";

describe("proxy-handler", () => {
  it("should calculate actual cost correctly", () => {
    resetManifest();
    loadPricingManifest(resolve("config", "pricing.yml"));

    const cost = calculateActualCost("gpt-4o", 1000, 500);
    // gpt-4o: input 0.0025/1k, output 0.01/1k
    // 1000 input = 0.0025, 500 output = 0.005
    expect(cost).toBeCloseTo(0.0075);
  });

  it("should produce deterministic request hashes", () => {
    const body = {
      model: "gpt-4o",
      messages: [{ role: "user", content: "test" }],
      temperature: 0.7,
    };

    const hash1 = computeRequestHash(body);
    const hash2 = computeRequestHash(body);
    expect(hash1).toBe(hash2);
    expect(hash1).toHaveLength(64);
  });

  it("should differentiate requests by content", () => {
    const hash1 = computeRequestHash({
      model: "gpt-4o",
      messages: [{ role: "user", content: "hello" }],
    });
    const hash2 = computeRequestHash({
      model: "gpt-4o",
      messages: [{ role: "user", content: "world" }],
    });
    expect(hash1).not.toBe(hash2);
  });

  it("should differentiate requests by model", () => {
    const msgs = [{ role: "user", content: "hello" }];
    const hash1 = computeRequestHash({ model: "gpt-4o", messages: msgs });
    const hash2 = computeRequestHash({ model: "gpt-4o-mini", messages: msgs });
    expect(hash1).not.toBe(hash2);
  });
});
