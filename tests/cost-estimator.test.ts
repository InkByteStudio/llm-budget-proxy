import { describe, it, expect, beforeEach } from "vitest";
import { estimateCost, calculateActualCost } from "../src/proxy/cost-estimator.js";
import { loadPricingManifest, resetManifest } from "../src/pricing/manifest.js";
import { resolve } from "node:path";

describe("cost-estimator", () => {
  beforeEach(() => {
    resetManifest();
    loadPricingManifest(resolve("config", "pricing.yml"));
  });

  it("should estimate cost for known model", () => {
    const estimate = estimateCost("gpt-4o", 1000, 500);
    expect(estimate).not.toBeNull();
    expect(estimate!.inputTokens).toBe(1000);
    expect(estimate!.maxOutputTokens).toBe(500);
    expect(estimate!.inputCost).toBeCloseTo(0.0025);
    expect(estimate!.worstCaseOutputCost).toBeCloseTo(0.005);
    expect(estimate!.worstCaseTotalCost).toBeCloseTo(0.0075);
  });

  it("should use model max output tokens when max_tokens not specified", () => {
    const estimate = estimateCost("gpt-4o", 1000);
    expect(estimate!.maxOutputTokens).toBe(16384);
  });

  it("should return null for unknown model", () => {
    const estimate = estimateCost("unknown-model-xyz", 1000);
    expect(estimate).toBeNull();
  });

  it("should calculate actual cost from real token counts", () => {
    const cost = calculateActualCost("gpt-4o", 1000, 500);
    expect(cost).toBeCloseTo(0.0025 + 0.005);
  });

  it("should handle gpt-4o-mini pricing", () => {
    const estimate = estimateCost("gpt-4o-mini", 1000, 1000);
    expect(estimate!.inputCost).toBeCloseTo(0.00015);
    expect(estimate!.worstCaseOutputCost).toBeCloseTo(0.0006);
  });
});
