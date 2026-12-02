import { defineHandler } from "void";
import { ai } from "void/ai";
import { UsageLimit } from "void/limits";
import {
  CARD_OCR_MODEL,
  cardOcrRequest,
  cardOcrRequestSchema,
  parseCardOcrCompletion,
} from "../../src/card-ocr";

export const POST = defineHandler.withValidator({
  body: cardOcrRequestSchema,
})(async (c, { body }) => {
  try {
    const result = await ai.run<typeof CARD_OCR_MODEL>(CARD_OCR_MODEL, cardOcrRequest(body.image));
    const fields = parseCardOcrCompletion(result);
    if (!fields) {
      console.error("card-ocr: unreadable model output", JSON.stringify(result.choices?.[0]));
      return c.json({ error: "unreadable" as const }, 422);
    }
    return c.json(fields);
  } catch (error) {
    if (error instanceof UsageLimit) return error.response();
    console.error("card-ocr: model call failed", CARD_OCR_MODEL, error);
    throw error;
  }
});
