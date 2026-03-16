import { getModelPricing, type PricingModel } from "../pricing/manifest.js";

export interface CostEstimate {
  inputTokens: number;
  maxOutputTokens: number;
  inputCost: number;
  worstCaseOutputCost: number;
  worstCaseTotalCost: number;
  model: string;
  pricing: PricingModel;
}

export function estimateCost(
  model: string,
  inputTokens: number,
  maxTokens?: number,
): CostEstimate | null {
  const pricing = getModelPricing(model);
  if (!pricing) return null;

  const maxOutputTokens = maxTokens ?? pricing.maxOutputTokens;
  const inputCost = (inputTokens / 1000) * pricing.inputPer1k;
  const worstCaseOutputCost = (maxOutputTokens / 1000) * pricing.outputPer1k;

  return {
    inputTokens,
    maxOutputTokens,
    inputCost,
    worstCaseOutputCost,
    worstCaseTotalCost: inputCost + worstCaseOutputCost,
    model,
    pricing,
  };
}

export function calculateActualCost(
  model: string,
  inputTokens: number,
  outputTokens: number,
): number {
  const pricing = getModelPricing(model);
  if (!pricing) return 0;

  const inputCost = (inputTokens / 1000) * pricing.inputPer1k;
  const outputCost = (outputTokens / 1000) * pricing.outputPer1k;
  return inputCost + outputCost;
}
