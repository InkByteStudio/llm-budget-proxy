import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { loadConfig } from "../src/config/loader.js";
import { writeFileSync, mkdirSync, rmSync } from "node:fs";
import { resolve } from "node:path";

describe("config-loader", () => {
  const testDir = resolve("tests", "_tmp_config");
  const testConfigPath = resolve(testDir, "test-config.yml");

  beforeEach(() => {
    mkdirSync(testDir, { recursive: true });
  });

  afterEach(() => {
    rmSync(testDir, { recursive: true, force: true });
    vi.restoreAllMocks();
  });

  it("should load a valid config file", () => {
    writeFileSync(testConfigPath, `
server:
  port: 3001
  host: "0.0.0.0"
  adminKey: "test-admin-key"
provider:
  name: openai
  baseUrl: "https://api.openai.com"
  apiKey: "sk-test"
rateLimits:
  default:
    rpm: 30
    tpm: 50000
budgets:
  defaultDaily: 5.0
  defaultMonthly: 50.0
modelDowngrade:
  enabled: false
cache:
  enabled: true
  defaultTtlSeconds: 1800
  maxEntries: 5000
database:
  path: "./data/test.db"
`);

    const config = loadConfig(testConfigPath);
    expect(config.server.port).toBe(3001);
    expect(config.provider.name).toBe("openai");
    expect(config.rateLimits.default.rpm).toBe(30);
    expect(config.budgets.defaultDaily).toBe(5.0);
    expect(config.cache.defaultTtlSeconds).toBe(1800);
  });

  it("should substitute environment variables", () => {
    vi.stubEnv("TEST_API_KEY", "sk-from-env");
    vi.stubEnv("TEST_ADMIN_KEY", "admin-from-env");

    writeFileSync(testConfigPath, `
server:
  port: 3000
  host: "0.0.0.0"
  adminKey: "\${TEST_ADMIN_KEY}"
provider:
  name: openai
  baseUrl: "https://api.openai.com"
  apiKey: "\${TEST_API_KEY}"
rateLimits:
  default:
    rpm: 60
    tpm: 100000
budgets:
  defaultDaily: 10.0
  defaultMonthly: 100.0
modelDowngrade:
  enabled: false
cache:
  enabled: true
  defaultTtlSeconds: 3600
  maxEntries: 10000
database:
  path: "./data/test.db"
`);

    const config = loadConfig(testConfigPath);
    expect(config.provider.apiKey).toBe("sk-from-env");
    expect(config.server.adminKey).toBe("admin-from-env");
  });

  it("should throw on missing config file", () => {
    expect(() => loadConfig("/nonexistent/config.yml")).toThrow("Config file not found");
  });

  it("should throw on invalid config", () => {
    writeFileSync(testConfigPath, `
server:
  port: "not-a-number"
`);

    expect(() => loadConfig(testConfigPath)).toThrow("Invalid configuration");
  });
});
