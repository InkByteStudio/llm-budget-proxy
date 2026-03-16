import type { FastifyRequest, FastifyReply } from "fastify";
import type Database from "better-sqlite3";
import type { Config } from "../config/schema.js";
import { countTokens, type ChatMessage } from "./token-counter.js";
import { estimateCost, calculateActualCost } from "./cost-estimator.js";
import { handleStreamingProxy } from "./stream.js";
import { recordRequest } from "../middleware/rate-limiter.js";
import { insertUsage } from "../storage/usage.js";
import { getBudgetStatus } from "../storage/budgets.js";
import {
  computeRequestHash,
  getCachedResponse,
  setCachedResponse,
  evictExpiredCache,
  evictOldestEntries,
} from "../storage/cache.js";

export function createProxyHandler(db: Database.Database, config: Config) {
  const cacheEvictionInterval = setInterval(() => {
    evictExpiredCache(db);
    evictOldestEntries(db, config.cache.maxEntries);
  }, 300_000);

  return Object.assign(async function proxyHandler(
    request: FastifyRequest,
    reply: FastifyReply,
  ): Promise<void> {
    const startTime = Date.now();
    const keyRecord = request.keyRecord!;
    const body = request.body as Record<string, unknown>;

    if (!body.model || typeof body.model !== "string") {
      reply.code(400).send({
        error: "invalid_request",
        message: "The 'model' field is required and must be a string.",
      });
      return;
    }

    const model = body.model;
    const messages = body.messages as ChatMessage[];
    const isStreaming = body.stream === true;
    const maxTokens = (body.max_tokens as number | undefined) ?? (body.max_completion_tokens as number | undefined);

    const inputTokens = countTokens(messages, model);
    const estimate = estimateCost(model, inputTokens, maxTokens);

    if (!estimate) {
      reply.code(400).send({
        error: "unknown_model",
        message: `Model "${model}" not found in pricing manifest. Update config/pricing.yml.`,
      });
      return;
    }

    reply.header("X-Estimated-Cost", estimate.worstCaseTotalCost.toFixed(6));
    reply.header("X-Input-Tokens", inputTokens);

    recordRequest(keyRecord.id, inputTokens);

    const wasDowngraded = reply.getHeader("X-Model-Downgraded") === "true";
    const originalModel = wasDowngraded
      ? (reply.getHeader("X-Original-Model") as string)
      : undefined;
    const effectiveModel = body.model as string;

    if (config.cache.enabled && !isStreaming) {
      const requestHash = computeRequestHash(body);
      const cached = getCachedResponse(db, requestHash);

      if (cached) {
        const latencyMs = Date.now() - startTime;
        insertUsage(db, {
          keyId: keyRecord.id,
          model: effectiveModel,
          inputTokens: cached.input_tokens,
          outputTokens: cached.output_tokens,
          costDollars: 0,
          cached: true,
          downgraded: wasDowngraded,
          originalModel,
          latencyMs,
        });

        if (keyRecord.budget_id) {
          const status = getBudgetStatus(db, keyRecord.budget_id);
          if (status) {
            reply.header("X-Budget-Limit", status.budget.limit_dollars.toFixed(4));
            reply.header("X-Budget-Remaining", status.remaining_dollars.toFixed(4));
            reply.header("X-Budget-Period", status.budget.period);
          }
        }

        reply.header("X-Cache", "HIT");
        reply.header("X-Request-Cost", "0.000000");
        reply.send(JSON.parse(cached.response_body));
        return;
      }

      reply.header("X-Cache", "MISS");
    }

    if (isStreaming) {
      await handleStreamingProxy(request, reply, db, config, keyRecord, effectiveModel, inputTokens, wasDowngraded, originalModel, startTime);
      return;
    }

    const upstreamUrl = `${config.provider.baseUrl}/v1/chat/completions`;

    let response: Response;
    try {
      response = await fetch(upstreamUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${config.provider.apiKey}`,
        },
        body: JSON.stringify(body),
      });
    } catch (err) {
      reply.code(502).send({
        error: "upstream_error",
        message: `Failed to connect to ${config.provider.name}: ${(err as Error).message}`,
      });
      return;
    }

    const responseBody = await response.text();

    if (!response.ok) {
      let errorParsed;
      try {
        errorParsed = JSON.parse(responseBody);
      } catch {
        errorParsed = { error: "invalid_upstream_response", message: responseBody.slice(0, 500) };
      }
      reply.code(response.status).send(errorParsed);
      return;
    }

    let parsed;
    try {
      parsed = JSON.parse(responseBody);
    } catch {
      reply.code(502).send({
        error: "invalid_upstream_response",
        message: "Upstream returned invalid JSON",
      });
      return;
    }
    const usage = parsed.usage ?? {};
    const actualInputTokens = usage.prompt_tokens ?? inputTokens;
    const actualOutputTokens = usage.completion_tokens ?? 0;
    const actualCost = calculateActualCost(effectiveModel, actualInputTokens, actualOutputTokens);
    const latencyMs = Date.now() - startTime;

    insertUsage(db, {
      keyId: keyRecord.id,
      model: effectiveModel,
      inputTokens: actualInputTokens,
      outputTokens: actualOutputTokens,
      costDollars: actualCost,
      downgraded: wasDowngraded,
      originalModel,
      latencyMs,
    });

    if (config.cache.enabled) {
      const requestHash = computeRequestHash(body);
      setCachedResponse(
        db,
        requestHash,
        effectiveModel,
        responseBody,
        actualInputTokens,
        actualOutputTokens,
        config.cache.defaultTtlSeconds,
      );
    }

    reply.header("X-Request-Cost", actualCost.toFixed(6));
    reply.header("X-Tokens-Used", actualInputTokens + actualOutputTokens);
    reply.send(parsed);
  }, { cacheEvictionInterval });
}
