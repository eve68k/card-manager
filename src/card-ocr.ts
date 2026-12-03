import { z } from "zod";

export const CARD_OCR_MODEL = "@cf/google/gemma-4-26b-a4b-it";

export const CARD_IMAGE_MAX_EDGE = 1280;

const CARD_IMAGE_DATA_URL_MAX_LENGTH = 4_000_000;

export const cardOcrRequestSchema = z.object({
  image: z
    .string()
    .max(CARD_IMAGE_DATA_URL_MAX_LENGTH)
    .regex(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/),
});

export type CardFields = { name: string; affiliation: string };

const cardFieldsSchema = z.object({
  name: z.string().catch(""),
  affiliation: z.string().catch(""),
});

export const CARD_OCR_PROMPT = [
  "この画像は名刺です。名刺に書かれている人の氏名と所属・肩書きを読み取ってください。",
  '出力は JSON だけにしてください: {"name": "氏名", "affiliation": "会社名・部署・肩書き"}',
  "氏名は名刺に書かれている表記のまま、姓と名の間に半角スペースを1つ入れてください。",
  "所属・肩書きは会社名、部署、役職をこの順に半角スペースで区切ってください。",
  "読み取れない項目は空文字にしてください。画像が名刺でなければ両方とも空文字にしてください。",
].join("\n");

export function cardOcrRequest(image: string) {
  return {
    messages: [
      {
        role: "user" as const,
        content: [
          { type: "text" as const, text: CARD_OCR_PROMPT },
          { type: "image_url" as const, image_url: { url: image } },
        ],
      },
    ],
    response_format: {
      type: "json_schema" as const,
      json_schema: {
        name: "business_card",
        schema: {
          type: "object",
          properties: { name: { type: "string" }, affiliation: { type: "string" } },
          required: ["name", "affiliation"],
        },
      },
    },
    chat_template_kwargs: { enable_thinking: false },
    max_tokens: 512,
    temperature: 0,
  };
}

type ChatCompletion = { choices?: { message?: { content?: string | null } }[] };

export function parseCardOcrCompletion(output: ChatCompletion): CardFields | null {
  return parseCardOcrResponse(output.choices?.[0]?.message?.content);
}

function normalize(value: string, maxLength: number): string {
  return value.replace(/\s+/g, " ").trim().slice(0, maxLength);
}

export function parseCardOcrResponse(response: unknown): CardFields | null {
  if (typeof response === "object" && response !== null) {
    const parsed = cardFieldsSchema.safeParse(response);
    if (!parsed.success) return null;
    const fields = {
      name: normalize(parsed.data.name, 100),
      affiliation: normalize(parsed.data.affiliation, 200),
    };
    return fields.name || fields.affiliation ? fields : null;
  }
  if (typeof response !== "string") return null;
  const start = response.indexOf("{");
  const end = response.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    return parseCardOcrResponse(JSON.parse(response.slice(start, end + 1)));
  } catch {
    return null;
  }
}

export type CardOcrMerge = {
  fill: Partial<CardFields>;
  suggestions: Partial<CardFields>;
};

const CARD_FIELD_KEYS = ["name", "affiliation"] as const satisfies readonly (keyof CardFields)[];

export function mergeCardOcr(current: CardFields, read: CardFields): CardOcrMerge {
  const merge: CardOcrMerge = { fill: {}, suggestions: {} };
  for (const key of CARD_FIELD_KEYS) {
    const value = read[key];
    if (!value || value === current[key].trim()) continue;
    if (current[key].trim() === "") merge.fill[key] = value;
    else merge.suggestions[key] = value;
  }
  return merge;
}
