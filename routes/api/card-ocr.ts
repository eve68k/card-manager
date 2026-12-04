import { defineHandler } from "void";
import { ai } from "void/ai";
import { UsageLimit } from "void/limits";
import {
  CARD_OCR_MODEL,
  cardOcrRequest,
  cardOcrRequestSchema,
  readCardOcrOutput,
} from "../../src/card-ocr";
import { clairicOutputSchema } from "../../src/clairic";

export const POST = defineHandler.withValidator({
  body: cardOcrRequestSchema,
})(async (c, { body }) => {
  try {
    const result = await ai.run(CARD_OCR_MODEL, cardOcrRequest(body.image));
    const output = clairicOutputSchema.safeParse(result);
    if (!output.success) {
      console.error("card-ocr: unexpected model output", {
        model: CARD_OCR_MODEL,
        issues: output.error.issues.map(({ path, code }) => `${path.join(".")}: ${code}`),
      });
      return c.json({ error: "unreadable" as const }, 422);
    }
    const { reading, log } = readCardOcrOutput(output.data);
    if (!reading) {
      console.error("card-ocr: unreadable model output", log);
      return c.json({ error: "unreadable" as const }, 422);
    }
    console.log("card-ocr: read", log);
    return c.json(reading);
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
