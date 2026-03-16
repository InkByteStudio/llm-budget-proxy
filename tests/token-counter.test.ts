import { describe, it, expect } from "vitest";
import { countTokens } from "../src/proxy/token-counter.js";

describe("token-counter", () => {
  it("should count tokens for simple messages", () => {
    const count = countTokens(
      [{ role: "user", content: "Hello, world!" }],
      "gpt-4o",
    );
    expect(count).toBeGreaterThan(0);
    expect(count).toBeLessThan(50);
  });

  it("should count more tokens for longer messages", () => {
    const short = countTokens(
      [{ role: "user", content: "Hi" }],
      "gpt-4o",
    );
    const long = countTokens(
      [{ role: "user", content: "This is a much longer message with many more words that should result in significantly more tokens being counted." }],
      "gpt-4o",
    );
    expect(long).toBeGreaterThan(short);
  });

  it("should handle multiple messages", () => {
    const single = countTokens(
      [{ role: "user", content: "Hello" }],
      "gpt-4o",
    );
    const multi = countTokens(
      [
        { role: "system", content: "You are a helpful assistant." },
        { role: "user", content: "Hello" },
      ],
      "gpt-4o",
    );
    expect(multi).toBeGreaterThan(single);
  });

  it("should handle messages with name field", () => {
    const count = countTokens(
      [{ role: "user", content: "Hello", name: "alice" }],
      "gpt-4o",
    );
    expect(count).toBeGreaterThan(0);
  });

  it("should handle unknown model gracefully", () => {
    const count = countTokens(
      [{ role: "user", content: "Test" }],
      "unknown-model",
    );
    expect(count).toBeGreaterThan(0);
  });

  it("should handle multipart content", () => {
    const count = countTokens(
      [{
        role: "user",
        content: [
          { type: "text", text: "What is in this image?" },
        ],
      }],
      "gpt-4o",
    );
    expect(count).toBeGreaterThan(0);
  });
});
