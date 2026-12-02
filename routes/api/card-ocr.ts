import { defineHandler } from "void";
import { ai } from "void/ai";
import { UsageLimit } from "void/limits";
import {
  CARD_OCR_MODEL,
  cardOcrMessages,
  cardOcrRequestSchema,
  parseCardOcrResponse,
} from "../../src/card-ocr";

export const POST = defineHandler.withValidator({
  body: cardOcrRequestSchema,
})(async (c, { body }) => {
  try {
    const result = await ai.run(CARD_OCR_MODEL, {
      messages: cardOcrMessages(body.image),
      max_tokens: 256,
      temperature: 0,
    });
    const fields = parseCardOcrResponse(result.response);
    if (!fields) return c.json({ error: "unreadable" as const }, 422);
    return c.json(fields);
  } catch (error) {
    if (error instanceof UsageLimit) return error.response();
    throw error;
  }
});
