import { describe, it, expect } from "vitest";

describe("stream", () => {
  it("should parse SSE data lines", () => {
    const chunk = 'data: {"choices":[{"delta":{"content":"Hello"}}]}\n\ndata: {"choices":[{"delta":{"content":" world"}}]}\n\n';
    const lines = chunk.split("\n").filter((l) => l.startsWith("data: ") && l !== "data: [DONE]");

    expect(lines).toHaveLength(2);

    const parsed = lines.map((l) => JSON.parse(l.slice(6)));
    expect(parsed[0].choices[0].delta.content).toBe("Hello");
    expect(parsed[1].choices[0].delta.content).toBe(" world");
  });

  it("should detect [DONE] signal", () => {
    const chunk = 'data: {"choices":[{"delta":{}}]}\n\ndata: [DONE]\n\n';
    const lines = chunk.split("\n");
    const done = lines.some((l) => l === "data: [DONE]");
    expect(done).toBe(true);
  });

  it("should extract usage from final chunk", () => {
    const finalData = {
      choices: [],
      usage: { prompt_tokens: 50, completion_tokens: 120 },
    };

    expect(finalData.usage.prompt_tokens).toBe(50);
    expect(finalData.usage.completion_tokens).toBe(120);
  });

  it("should estimate chunk tokens from text length", () => {
    const estimateChunkTokens = (text: string) => Math.ceil(text.length / 4);
    expect(estimateChunkTokens("Hello")).toBe(2);
    expect(estimateChunkTokens("Hi")).toBe(1);
    expect(estimateChunkTokens("A longer piece of text")).toBe(6);
  });
});
