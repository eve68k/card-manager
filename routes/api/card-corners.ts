import { defineHandler } from "void";
import { ai } from "void/ai";
import { UsageLimit } from "void/limits";
import { cardCornerRequest, parseCardCornerCompletion } from "../../src/card-corners";
import { CARD_OCR_MODEL, cardOcrRequestSchema } from "../../src/card-ocr";

export const POST = defineHandler.withValidator({
  body: cardOcrRequestSchema,
})(async (c, { body }) => {
  try {
    const result = await ai.run<typeof CARD_OCR_MODEL>(
      CARD_OCR_MODEL,
      cardCornerRequest(body.image),
    );
    const corners = parseCardCornerCompletion(result);
    if (!corners) {
      const choice = result.choices?.[0];
      console.error("card-corners: unreadable model output", {
        model: CARD_OCR_MODEL,
        finishReason: choice?.finish_reason,
        contentLength: choice?.message.content?.length ?? 0,
      });
      return c.json({ error: "unreadable" as const }, 422);
    }
    console.log("card-corners: located", {
      model: CARD_OCR_MODEL,
      found: corners.filter((corner) => corner !== null).length,
    });
    return c.json({ corners });
  } catch (error) {
    if (error instanceof UsageLimit) {
      console.error("card-corners: usage limit", { model: CARD_OCR_MODEL, reason: error.reason });
      return error.response();
    }
    console.error("card-corners: model call failed", {
      model: CARD_OCR_MODEL,
      error: error instanceof Error ? `${error.name}: ${error.message}` : String(error),
    });
    return c.json({ error: "service" as const }, 502);
  }
});
