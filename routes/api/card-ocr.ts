import { defineHandler } from "void";
import { ai } from "void/ai";
import { UsageLimit } from "void/limits";
import {
  CARD_OCR_MODEL,
  cardOcrRequest,
  cardOcrRequestSchema,
  parseCardOcrCompletion,
} from "#features/card-image/server";

export const POST = defineHandler.withValidator({
  body: cardOcrRequestSchema,
})(async (c, { body }) => {
  try {
    const result = await ai.run<typeof CARD_OCR_MODEL>(CARD_OCR_MODEL, cardOcrRequest(body.image));
    const fields = parseCardOcrCompletion(result);
    if (!fields) {
      const choice = result.choices?.[0];
      console.error("card-ocr: unreadable model output", {
        model: CARD_OCR_MODEL,
        finishReason: choice?.finish_reason,
        contentLength: choice?.message.content?.length ?? 0,
      });
      return c.json({ error: "unreadable" as const }, 422);
    }
    return c.json(fields);
  } catch (error) {
    if (error instanceof UsageLimit) {
      console.error("card-ocr: usage limit", { model: CARD_OCR_MODEL, reason: error.reason });
      return error.response();
    }
    console.error("card-ocr: model call failed", {
      model: CARD_OCR_MODEL,
      error: error instanceof Error ? `${error.name}: ${error.message}` : String(error),
    });
    return c.json({ error: "service" as const }, 502);
  }
});
