import type { FastifyRequest, FastifyReply } from "fastify";
import type Database from "better-sqlite3";
import { timingSafeEqual } from "node:crypto";
import { lookupKey, type KeyRecord } from "../storage/keys.js";

declare module "fastify" {
  interface FastifyRequest {
    keyRecord?: KeyRecord;
  }
}

export function createAuthMiddleware(db: Database.Database) {
  return async function authMiddleware(
    request: FastifyRequest,
    reply: FastifyReply,
  ): Promise<void> {
    const authHeader = request.headers.authorization;
    if (!authHeader) {
      reply.code(401).send({ error: "missing_api_key", message: "Authorization header required" });
      return;
    }

    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    if (!match) {
      reply.code(401).send({ error: "invalid_auth_format", message: "Expected: Authorization: Bearer <key>" });
      return;
    }

    const token = match[1];
    if (!token.startsWith("lbp_")) {
      reply.code(401).send({ error: "invalid_key_format", message: "API key must start with lbp_" });
      return;
    }

    const keyRecord = lookupKey(db, token);
    if (!keyRecord) {
      reply.code(401).send({ error: "invalid_api_key", message: "API key not found" });
      return;
    }

    if (keyRecord.revoked_at) {
      reply.code(401).send({ error: "key_revoked", message: "API key has been revoked" });
      return;
    }

    request.keyRecord = keyRecord;
  };
}

export function createAdminAuthMiddleware(adminKey: string) {
  return async function adminAuthMiddleware(
    request: FastifyRequest,
    reply: FastifyReply,
  ): Promise<void> {
    const authHeader = request.headers.authorization;
    const queryKey = (request.query as Record<string, string>).admin_key;
    const token = authHeader?.replace(/^Bearer\s+/i, "") ?? queryKey;

    if (!token) {
      reply.code(401).send({ error: "unauthorized", message: "Valid admin key required" });
      return;
    }

    const tokenBuf = Buffer.from(token);
    const keyBuf = Buffer.from(adminKey);
    if (tokenBuf.length !== keyBuf.length || !timingSafeEqual(tokenBuf, keyBuf)) {
      reply.code(401).send({ error: "unauthorized", message: "Valid admin key required" });
      return;
    }
  };
}
