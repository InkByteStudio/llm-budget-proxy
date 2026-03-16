import type { FastifyRequest, FastifyReply } from "fastify";
import type Database from "better-sqlite3";
import type { Config } from "../config/schema.js";
import type { KeyRecord } from "../storage/keys.js";
import { calculateActualCost } from "./cost-estimator.js";
import { insertUsage } from "../storage/usage.js";

export async function handleStreamingProxy(
  request: FastifyRequest,
  reply: FastifyReply,
  db: Database.Database,
  config: Config,
  keyRecord: KeyRecord,
  model: string,
  inputTokens: number,
  wasDowngraded: boolean,
  originalModel: string | undefined,
  startTime: number,
): Promise<void> {
  const body = { ...(request.body as Record<string, unknown>) };

  if (!body.stream_options || typeof body.stream_options !== "object") {
    body.stream_options = {};
  }
  (body.stream_options as Record<string, unknown>).include_usage = true;

  const upstreamUrl = `${config.provider.baseUrl}/v1/chat/completions`;
  const controller = new AbortController();

  request.raw.on("close", () => {
    if (!request.raw.complete) {
      controller.abort();
    }
  });

  let response: Response;
  try {
    response = await fetch(upstreamUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${config.provider.apiKey}`,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
  } catch (err) {
    if ((err as Error).name === "AbortError") {
      recordPartialUsage(db, keyRecord.id, model, inputTokens, 0, wasDowngraded, originalModel, startTime);
      return;
    }
    reply.code(502).send({
      error: "upstream_error",
      message: `Failed to connect to ${config.provider.name}: ${(err as Error).message}`,
    });
    return;
  }

  if (!response.ok) {
    const errorBody = await response.text();
    let parsed;
    try {
      parsed = JSON.parse(errorBody);
    } catch {
      parsed = { error: "invalid_upstream_response", message: errorBody.slice(0, 500) };
    }
    reply.code(response.status).send(parsed);
    return;
  }

  reply.raw.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache",
    "Connection": "keep-alive",
    "X-Cache": "MISS",
  });

  const reader = response.body?.getReader();
  if (!reader) {
    reply.raw.end();
    return;
  }

  const decoder = new TextDecoder();
  let accumulatedOutputTokens = 0;
  let finalUsage: { prompt_tokens?: number; completion_tokens?: number } | null = null;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      const chunk = decoder.decode(value, { stream: true });

      if (request.raw.destroyed) {
        reader.cancel();
        break;
      }

      reply.raw.write(chunk);

      const lines = chunk.split("\n");
      for (const line of lines) {
        if (!line.startsWith("data: ") || line === "data: [DONE]") continue;

        try {
          const data = JSON.parse(line.slice(6));
          if (data.usage) {
            finalUsage = data.usage;
          }
          const delta = data.choices?.[0]?.delta;
          if (delta?.content) {
            accumulatedOutputTokens += estimateChunkTokens(delta.content);
          }
        } catch {
          // skip unparseable chunks
        }
      }
    }
  } catch (err) {
    if ((err as Error).name !== "AbortError") {
      console.error("Stream error:", (err as Error).message);
    }
  }

  reply.raw.end();

  const actualInputTokens = finalUsage?.prompt_tokens ?? inputTokens;
  const actualOutputTokens = finalUsage?.completion_tokens ?? accumulatedOutputTokens;
  const actualCost = calculateActualCost(model, actualInputTokens, actualOutputTokens);
  const latencyMs = Date.now() - startTime;

  insertUsage(db, {
    keyId: keyRecord.id,
    model,
    inputTokens: actualInputTokens,
    outputTokens: actualOutputTokens,
    costDollars: actualCost,
    downgraded: wasDowngraded,
    originalModel,
    latencyMs,
  });
}

function recordPartialUsage(
  db: Database.Database,
  keyId: number,
  model: string,
  inputTokens: number,
  outputTokens: number,
  downgraded: boolean,
  originalModel: string | undefined,
  startTime: number,
): void {
  const actualCost = calculateActualCost(model, inputTokens, outputTokens);
  insertUsage(db, {
    keyId,
    model,
    inputTokens,
    outputTokens,
    costDollars: actualCost,
    downgraded,
    originalModel,
    latencyMs: Date.now() - startTime,
  });
}

function estimateChunkTokens(text: string): number {
  return Math.ceil(text.length / 4);
}
