import { encoding_for_model, type TiktokenModel } from "tiktoken";

const MODEL_ENCODING_MAP: Record<string, TiktokenModel> = {
  "gpt-4o": "gpt-4o",
  "gpt-4o-mini": "gpt-4o-mini",
  "gpt-4-turbo": "gpt-4-turbo",
  "gpt-4": "gpt-4",
  "gpt-3.5-turbo": "gpt-3.5-turbo",
};

const DEFAULT_ENCODING: TiktokenModel = "gpt-4o";

export function countTokens(messages: ChatMessage[], model: string): number {
  const tiktokenModel = MODEL_ENCODING_MAP[model] ?? DEFAULT_ENCODING;

  let enc;
  try {
    enc = encoding_for_model(tiktokenModel);
  } catch {
    enc = encoding_for_model(DEFAULT_ENCODING);
  }

  try {
    let tokenCount = 0;

    for (const message of messages) {
      tokenCount += 4;
      if (message.role) {
        tokenCount += enc.encode(message.role).length;
      }
      if (typeof message.content === "string") {
        tokenCount += enc.encode(message.content).length;
      } else if (Array.isArray(message.content)) {
        for (const part of message.content) {
          if (part.type === "text" && part.text) {
            tokenCount += enc.encode(part.text).length;
          }
        }
      }
      if (message.name) {
        tokenCount += enc.encode(message.name).length + 1;
      }
    }

    tokenCount += 2;
    return tokenCount;
  } finally {
    enc.free();
  }
}

export interface ChatMessage {
  role: string;
  content: string | ContentPart[];
  name?: string;
}

interface ContentPart {
  type: string;
  text?: string;
}
