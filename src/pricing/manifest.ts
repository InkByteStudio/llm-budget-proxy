import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { parse as parseYaml } from "yaml";
import { z } from "zod";

const pricingModelSchema = z.object({
  inputPer1k: z.number().positive(),
  outputPer1k: z.number().positive(),
  cachedInputPer1k: z.number().positive().optional(),
  maxOutputTokens: z.number().positive(),
});

const pricingManifestSchema = z.object({
  version: z.string(),
  provider: z.string(),
  models: z.record(z.string(), pricingModelSchema),
});

export type PricingModel = z.infer<typeof pricingModelSchema>;
export type PricingManifest = z.infer<typeof pricingManifestSchema>;

let manifest: PricingManifest | null = null;

export function loadPricingManifest(manifestPath?: string): PricingManifest {
  if (manifest) return manifest;

  const resolvedPath = manifestPath ?? resolve("config", "pricing.yml");

  if (!existsSync(resolvedPath)) {
    throw new Error(`Pricing manifest not found: ${resolvedPath}`);
  }

  const raw = readFileSync(resolvedPath, "utf-8");
  const parsed = parseYaml(raw);

  const result = pricingManifestSchema.safeParse(parsed);
  if (!result.success) {
    const errors = result.error.issues
      .map((i) => `  - ${i.path.join(".")}: ${i.message}`)
      .join("\n");
    throw new Error(`Invalid pricing manifest:\n${errors}`);
  }

  manifest = result.data;
  return manifest;
}

export function getModelPricing(model: string): PricingModel | null {
  const m = manifest ?? loadPricingManifest();
  return m.models[model] ?? null;
}

export function resetManifest(): void {
  manifest = null;
}
