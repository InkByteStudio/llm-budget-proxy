import { describe, it, expect, beforeEach, vi } from "vitest";
import { sendBudgetAlert, clearDebounce, type WebhookPayload } from "../src/alerts/webhook.js";

describe("webhook", () => {
  beforeEach(() => {
    clearDebounce();
    vi.restoreAllMocks();
  });

  const payload: WebhookPayload = {
    event: "budgetWarning",
    timestamp: new Date().toISOString(),
    keyName: "test-key",
    team: "team-a",
    details: {
      budgetName: "test-budget",
      period: "daily",
      limitDollars: 10.0,
      consumedDollars: 8.5,
      percentUsed: 85,
    },
  };

  it("should send webhook with correct payload", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(null, { status: 200 }),
    );

    const result = await sendBudgetAlert("https://hooks.example.com/test", payload);
    expect(result).toBe(true);
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    const call = fetchSpy.mock.calls[0];
    expect(call[0]).toBe("https://hooks.example.com/test");
    const body = JSON.parse((call[1] as RequestInit).body as string);
    expect(body.event).toBe("budgetWarning");
    expect(body.keyName).toBe("test-key");
  });

  it("should debounce duplicate alerts", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(null, { status: 200 }),
    );

    await sendBudgetAlert("https://hooks.example.com/test", payload);
    const second = await sendBudgetAlert("https://hooks.example.com/test", payload);
    expect(second).toBe(false);
  });

  it("should allow different events for same key", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(null, { status: 200 }),
    );

    await sendBudgetAlert("https://hooks.example.com/test", payload);
    const exceeded = await sendBudgetAlert("https://hooks.example.com/test", {
      ...payload,
      event: "budgetExceeded",
    });
    expect(exceeded).toBe(true);
  });

  it("should handle fetch failures gracefully", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("network error"));

    const result = await sendBudgetAlert("https://hooks.example.com/test", payload);
    expect(result).toBe(false);
  });
});
