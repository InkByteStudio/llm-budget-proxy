import type { FastifyRequest, FastifyReply } from "fastify";
import type { Config } from "../config/schema.js";

interface WindowEntry {
  timestamp: number;
  tokens: number;
}

const windows = new Map<string, WindowEntry[]>();

const WINDOW_MS = 60_000;

export function createRateLimiter(config: Config) {
  return async function rateLimiterMiddleware(
    request: FastifyRequest,
    reply: FastifyReply,
  ): Promise<void> {
    const keyRecord = request.keyRecord;
    if (!keyRecord) return;

    const limits = resolveRateLimits(config, keyRecord.name);
    const windowKey = `key:${keyRecord.id}`;
    const now = Date.now();

    const entries = windows.get(windowKey) ?? [];
    const validEntries = entries.filter((e) => now - e.timestamp < WINDOW_MS);
    windows.set(windowKey, validEntries);

    const currentRpm = validEntries.length;
    const currentTpm = validEntries.reduce((sum, e) => sum + e.tokens, 0);

    reply.header("X-RateLimit-Limit-RPM", limits.rpm);
    reply.header("X-RateLimit-Remaining-RPM", Math.max(0, limits.rpm - currentRpm));
    reply.header("X-RateLimit-Limit-TPM", limits.tpm);
    reply.header("X-RateLimit-Remaining-TPM", Math.max(0, limits.tpm - currentTpm));

    if (currentRpm >= limits.rpm) {
      const oldestValid = validEntries[0];
      const retryAfter = oldestValid
        ? Math.ceil((oldestValid.timestamp + WINDOW_MS - now) / 1000)
        : 60;

      reply.code(429).header("Retry-After", retryAfter).send({
        error: "rate_limit_exceeded",
        message: `RPM limit exceeded (${limits.rpm}/min)`,
        retryAfter,
      });
      return;
    }

    if (currentTpm >= limits.tpm) {
      const oldestValid = validEntries[0];
      const retryAfter = oldestValid
        ? Math.ceil((oldestValid.timestamp + WINDOW_MS - now) / 1000)
        : 60;

      reply.code(429).header("Retry-After", retryAfter).send({
        error: "token_rate_limit_exceeded",
        message: `TPM limit exceeded (${limits.tpm}/min)`,
        retryAfter,
      });
      return;
    }
  };
}

export function recordRequest(keyId: number, tokenCount: number): void {
  const windowKey = `key:${keyId}`;
  const entries = windows.get(windowKey) ?? [];
  entries.push({ timestamp: Date.now(), tokens: tokenCount });
  windows.set(windowKey, entries);
}

function resolveRateLimits(
  config: Config,
  keyName: string,
): { rpm: number; tpm: number } {
  for (const override of config.rateLimits.overrides) {
    if (matchPattern(override.keyPattern, keyName)) {
      return { rpm: override.rpm, tpm: override.tpm };
    }
  }
  return config.rateLimits.default;
}

function matchPattern(pattern: string, value: string): boolean {
  if (pattern.endsWith("*")) {
    return value.startsWith(pattern.slice(0, -1));
  }
  return pattern === value;
}

export function clearWindows(): void {
  windows.clear();
}
