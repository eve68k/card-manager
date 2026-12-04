import { defineHandler } from "void";
import { ai } from "void/ai";
import { UsageLimit } from "void/limits";
import {
  CARD_OCR_MODEL,
  cardOcrRequest,
  cardOcrRequestSchema,
  cornerConfidences,
  parseCardOcrAnswers,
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
    const { answers, truncated, usage } = output.data;
    const confidences = cornerConfidences(answers);
    const fields = parseCardOcrAnswers(output.data);
    const summary = {
      model: CARD_OCR_MODEL,
      truncated,
      passes: usage.passes,
      inputTokens: usage.input_tokens,
      minCornerConfidence: Math.min(...confidences),
      corners: fields?.corners ? "used" : "rejected",
    };
    if (!fields) {
      console.error("card-ocr: unreadable model output", {
        ...summary,
        failures: Object.entries(answers)
          .filter(([, answer]) => answer.failure_reason)
          .map(([name, answer]) => `${name}: ${answer.failure_reason}`),
      });
      return c.json({ error: "unreadable" as const }, 422);
    }
    console.log("card-ocr: read", summary);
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
