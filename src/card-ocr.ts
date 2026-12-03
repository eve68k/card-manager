import { z } from "zod";
import { isConvexQuad, orderCorners, quadArea, type Quad } from "./card-crop";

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

export type CardReading = CardFields & { corners: Quad | null };

export const CARD_CORNER_SCALE = 1000;

const MIN_CARD_AREA_RATIO = 0.05;

const cornerSchema = z.object({ x: z.number(), y: z.number() });

const cardReadingSchema = z.object({
  name: z.string().catch(""),
  affiliation: z.string().catch(""),
  corners: z.unknown().optional(),
});

export function parseCardCorners(value: unknown, scale = CARD_CORNER_SCALE): Quad | null {
  const parsed = z.array(cornerSchema).length(4).safeParse(value);
  if (!parsed.success) return null;
  const points = parsed.data.map(({ x, y }) => ({ x: x / scale, y: y / scale }));
  if (points.some(({ x, y }) => ![x, y].every((v) => Number.isFinite(v) && v >= 0 && v <= 1)))
    return null;
  const quad = orderCorners(points);
  if (!isConvexQuad(quad) || quadArea(quad) < MIN_CARD_AREA_RATIO) return null;
  return quad;
}

export const CARD_OCR_PROMPT = [
  "この画像は名刺です。名刺に書かれている人の氏名と所属・肩書きを読み取ってください。",
  '出力は JSON だけにしてください: {"name": "氏名", "affiliation": "会社名・部署・肩書き", "corners": [{"x": 0, "y": 0}, ...]}',
  "氏名は名刺に書かれている表記のまま、姓と名の間に半角スペースを1つ入れてください。",
  "所属・肩書きは会社名、部署、役職をこの順に半角スペースで区切ってください。",
  "読み取れない項目は空文字にしてください。画像が名刺でなければ両方とも空文字にしてください。",
  `名刺の紙の四隅の位置を corners に入れてください。画像の左上を (0, 0)、右下を (${CARD_CORNER_SCALE}, ${CARD_CORNER_SCALE}) とした整数の座標で、名刺の左上・右上・右下・左下の順に4つ並べます。`,
  "名刺が斜めに写っていても、紙の角そのものの位置を答えてください。名刺の四隅が分からなければ corners は空の配列にしてください。",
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
          properties: {
            name: { type: "string" },
            affiliation: { type: "string" },
            corners: {
              type: "array",
              items: {
                type: "object",
                properties: { x: { type: "number" }, y: { type: "number" } },
                required: ["x", "y"],
              },
            },
          },
          required: ["name", "affiliation", "corners"],
        },
      },
    },
    chat_template_kwargs: { enable_thinking: false },
    max_tokens: 512,
    temperature: 0,
  };
}

type ChatCompletion = { choices?: { message?: { content?: string | null } }[] };

export function parseCardOcrCompletion(output: ChatCompletion): CardReading | null {
  return parseCardOcrResponse(output.choices?.[0]?.message?.content);
}

function normalize(value: string, maxLength: number): string {
  return value.replace(/\s+/g, " ").trim().slice(0, maxLength);
}

export function parseCardOcrResponse(
  response: unknown,
  scale = CARD_CORNER_SCALE,
): CardReading | null {
  if (typeof response === "object" && response !== null) {
    const parsed = cardReadingSchema.safeParse(response);
    if (!parsed.success) return null;
    const reading = {
      name: normalize(parsed.data.name, 100),
      affiliation: normalize(parsed.data.affiliation, 200),
      corners: parseCardCorners(parsed.data.corners, scale),
    };
    return reading.name || reading.affiliation || reading.corners ? reading : null;
  }
  if (typeof response !== "string") return null;
  const start = response.indexOf("{");
  const end = response.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    return parseCardOcrResponse(JSON.parse(response.slice(start, end + 1)), scale);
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
