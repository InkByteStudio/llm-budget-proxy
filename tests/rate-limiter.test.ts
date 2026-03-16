import { describe, it, expect, beforeEach } from "vitest";
import { recordRequest, clearWindows } from "../src/middleware/rate-limiter.js";

describe("rate-limiter", () => {
  beforeEach(() => {
    clearWindows();
  });

  it("should record requests in the sliding window", () => {
    recordRequest(1, 100);
    recordRequest(1, 200);
    // No assertion on internal state — just ensure no errors
  });

  it("should handle multiple keys independently", () => {
    recordRequest(1, 100);
    recordRequest(2, 200);
    recordRequest(1, 50);
    // Each key maintains its own window
  });
});
