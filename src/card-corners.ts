import { z } from "zod";
import { isConvexQuad, quadArea, type Point, type Quad, type Size } from "./card-crop";
import { CARD_CORNER_SCALE } from "./card-ocr";

export const CORNER_TILE_SIZE = 504;

export const CORNER_TILE_GAP = 16;

export const CORNER_MOSAIC_SIZE = CORNER_TILE_SIZE * 2 + CORNER_TILE_GAP;

const CORNER_WINDOW_RATIO = 0.12;

const AREA_RATIO_RANGE = [0.8, 1.25] as const;

const CORNER_KEYS = ["top_left", "top_right", "bottom_right", "bottom_left"] as const;

const TILE_CELLS: readonly Point[] = [
  { x: 0, y: 0 },
  { x: 1, y: 0 },
  { x: 1, y: 1 },
  { x: 0, y: 1 },
];

export type CornerWindow = { x: number; y: number; size: number };

export type CornerAnswer = readonly (Point | null)[];

export function cornerWindows(quad: Quad, { width, height }: Size): CornerWindow[] {
  const size = Math.min(width, height, 2 * CORNER_WINDOW_RATIO * Math.max(width, height));
  return quad.map(({ x, y }) => ({
    x: Math.min(width - size, Math.max(0, x - size / 2)),
    y: Math.min(height - size, Math.max(0, y - size / 2)),
    size,
  }));
}

export function cornerTile(index: number): Point {
  const cell = TILE_CELLS[index]!;
  return {
    x: cell.x * (CORNER_TILE_SIZE + CORNER_TILE_GAP),
    y: cell.y * (CORNER_TILE_SIZE + CORNER_TILE_GAP),
  };
}

function fromMosaic(point: Point, index: number, window: CornerWindow): Point | null {
  const tile = cornerTile(index);
  const u = (point.x * CORNER_MOSAIC_SIZE - tile.x) / CORNER_TILE_SIZE;
  const v = (point.y * CORNER_MOSAIC_SIZE - tile.y) / CORNER_TILE_SIZE;
  if (!(u > 0 && u < 1 && v > 0 && v < 1)) return null;
  return { x: window.x + u * window.size, y: window.y + v * window.size };
}

export function refineCorners(rough: Quad, windows: CornerWindow[], answer: CornerAnswer): Quad {
  const refined = rough.map((corner, i) => {
    const point = answer[i];
    return (point && fromMosaic(point, i, windows[i]!)) ?? corner;
  }) as unknown as Quad;
  const areaRatio = quadArea(refined) / quadArea(rough);
  const plausible =
    isConvexQuad(refined) && areaRatio >= AREA_RATIO_RANGE[0] && areaRatio <= AREA_RATIO_RANGE[1];
  return plausible ? refined : rough;
}

export async function fitCorners(
  rough: Quad,
  image: Size,
  ask: (windows: CornerWindow[]) => Promise<CornerAnswer>,
): Promise<Quad> {
  const windows = cornerWindows(rough, image);
  try {
    return refineCorners(rough, windows, await ask(windows));
  } catch {
    return rough;
  }
}

export const CARD_CORNER_PROMPT = [
  "この画像は、名刺の写真から名刺の四つの角のまわりを切り出して拡大し、2×2 に並べたものです。",
  "左上の区画には名刺の左上の角、右上の区画には右上の角、右下の区画には右下の角、左下の区画には左下の角のまわりが写っています。区画の間は灰色の帯で区切っています。",
  "それぞれの区画で、名刺の紙の角、つまり紙の縁と縁が交わる点の位置を答えてください。影、机の模様、名刺に印刷された枠線や文字ではなく、紙そのものの角を答えます。角が丸い名刺なら、縁をまっすぐ延ばして交わる点を答えます。",
  `座標は画像全体の左上を (0, 0)、右下を (${CARD_CORNER_SCALE}, ${CARD_CORNER_SCALE}) とした整数です。`,
  "角がその区画に写っていなければ、その角の found を false にしてください。",
  '出力は JSON だけにしてください: {"top_left": {"found": true, "x": 0, "y": 0}, "top_right": {...}, "bottom_right": {...}, "bottom_left": {...}}',
].join("\n");

const cornerProperty = {
  type: "object",
  properties: { found: { type: "boolean" }, x: { type: "number" }, y: { type: "number" } },
  required: ["found", "x", "y"],
} as const;

export function cardCornerRequest(image: string) {
  return {
    messages: [
      {
        role: "user" as const,
        content: [
          { type: "text" as const, text: CARD_CORNER_PROMPT },
          { type: "image_url" as const, image_url: { url: image } },
        ],
      },
    ],
    response_format: {
      type: "json_schema" as const,
      json_schema: {
        name: "business_card_corners",
        schema: {
          type: "object",
          properties: Object.fromEntries(CORNER_KEYS.map((key) => [key, cornerProperty])),
          required: [...CORNER_KEYS],
        },
      },
    },
    chat_template_kwargs: { enable_thinking: false },
    max_tokens: 256,
    temperature: 0,
  };
}

const answeredCorner = z
  .object({ found: z.boolean(), x: z.number(), y: z.number() })
  .transform(({ found, x, y }) => (found ? { x, y } : null))
  .catch(null);

const cornerAnswerSchema = z.object(
  Object.fromEntries(CORNER_KEYS.map((key) => [key, answeredCorner])) as Record<
    (typeof CORNER_KEYS)[number],
    typeof answeredCorner
  >,
);

export const cornerAnswerResponseSchema = z.object({
  corners: z.array(z.object({ x: z.number(), y: z.number() }).nullable()).length(4),
});

export function parseCardCornerResponse(response: unknown): CornerAnswer | null {
  let value = response;
  if (typeof response === "string") {
    const start = response.indexOf("{");
    const end = response.lastIndexOf("}");
    if (start < 0 || end <= start) return null;
    try {
      value = JSON.parse(response.slice(start, end + 1));
    } catch {
      return null;
    }
  }
  const parsed = cornerAnswerSchema.safeParse(value);
  if (!parsed.success) return null;
  const corners = CORNER_KEYS.map((key) => {
    const point = parsed.data[key];
    return point && { x: point.x / CARD_CORNER_SCALE, y: point.y / CARD_CORNER_SCALE };
  });
  return corners.some((point) => point !== null) ? corners : null;
}

type ChatCompletion = { choices?: { message?: { content?: string | null } }[] };

export function parseCardCornerCompletion(output: ChatCompletion): CornerAnswer | null {
  return parseCardCornerResponse(output.choices?.[0]?.message?.content);
}
