import { z } from "zod";

export const CLAIRIC_MODEL = "@cf/cloudflare/clairic";

export type ClairicTextField = {
  type: "text";
  instructions?: string;
  maxLength?: number;
};

export type ClairicEstimateField = {
  type: "estimate";
  instructions?: string;
  min: number;
  max: number;
  step?: number;
  scale?: "linear" | "log";
};

export type ClairicField = ClairicTextField | ClairicEstimateField;

export type ClairicImage = {
  content_type: string;
  base64: string;
  rotation?: 0 | 90 | 180 | 270;
};

export type ClairicRequest = {
  model: typeof CLAIRIC_MODEL;
  state?: string;
  images?: ClairicImage[];
  fields: Record<string, ClairicField>;
};

export const clairicAnswerSchema = z.object({
  type: z.string(),
  value: z.unknown(),
  valid: z.boolean().optional(),
  confidence: z.number().optional(),
  failure_reason: z.string().optional(),
  median: z.number().optional().catch(undefined),
  p10: z.number().optional().catch(undefined),
  p90: z.number().optional().catch(undefined),
});

export type ClairicAnswer = z.infer<typeof clairicAnswerSchema>;

export const clairicOutputSchema = z.object({
  model: z.string(),
  answers: z.record(z.string(), clairicAnswerSchema),
  truncated: z.boolean(),
  usage: z.object({
    input_tokens: z.number(),
    output_tokens: z.number(),
    passes: z.number().optional(),
  }),
});

export type ClairicOutput = z.infer<typeof clairicOutputSchema>;

export function clairicImageFromDataUrl(dataUrl: string): ClairicImage {
  const comma = dataUrl.indexOf(",");
  return {
    content_type: dataUrl.slice("data:".length, dataUrl.indexOf(";")),
    base64: dataUrl.slice(comma + 1),
    rotation: 0,
  };
}
