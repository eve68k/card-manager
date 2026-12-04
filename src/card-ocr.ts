import { z } from "zod";
import { isConvexQuad, orderCorners, quadArea, type Point, type Quad } from "./card-crop";
import {
  CLAIRIC_MODEL,
  clairicImageFromDataUrl,
  type ClairicAnswer,
  type ClairicField,
  type ClairicOutput,
  type ClairicRequest,
} from "./clairic";

export const CARD_OCR_MODEL = CLAIRIC_MODEL;

export const CARD_IMAGE_MAX_EDGE = 1280;

const CARD_IMAGE_DATA_URL_MAX_LENGTH = 4_000_000;

export const cardOcrRequestSchema = z.object({
  image: z
    .string()
    .max(CARD_IMAGE_DATA_URL_MAX_LENGTH)
    .regex(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/),
});

export type CardFields = { name: string; affiliation: string };

export const CARD_CORNERS = ["top_left", "top_right", "bottom_right", "bottom_left"] as const;

export type CardCornerName = (typeof CARD_CORNERS)[number];

const CARD_CORNERS_REJECTIONS = [
  "missing",
  "spread",
  "outside",
  "not_convex",
  "too_small",
] as const;

export type CardCornersRejection = (typeof CARD_CORNERS_REJECTIONS)[number];

const axisEstimateSchema = z.object({ median: z.number(), p10: z.number(), p90: z.number() });

export type AxisEstimate = z.infer<typeof axisEstimateSchema>;

const cornerEstimateSchema = z.object({
  corner: z.enum(CARD_CORNERS),
  x: axisEstimateSchema.nullable(),
  y: axisEstimateSchema.nullable(),
});

export type CornerEstimate = z.infer<typeof cornerEstimateSchema>;

const cardCornerEstimatesSchema = z.object({
  corners: z.array(cornerEstimateSchema),
  rejected: z.enum(CARD_CORNERS_REJECTIONS).nullable(),
});

export type CardCornerEstimates = z.infer<typeof cardCornerEstimatesSchema>;

export type CardLocation = { corners: Quad | null; estimates: CardCornerEstimates | null };

export type CardReading = CardFields & CardLocation;

export const CARD_CORNER_SCALE = 1000;

const MIN_CARD_AREA_RATIO = 0.05;

const cornerSchema = z.object({ x: z.number(), y: z.number() });

const cardReadingSchema = z.object({
  name: z.string().catch(""),
  affiliation: z.string().catch(""),
  corners: z.unknown().optional(),
  estimates: cardCornerEstimatesSchema.nullable().optional().catch(null),
});

type CardCornersCheck = { quad: Quad } | { rejected: CardCornersRejection };

function checkCardCorners(points: readonly Point[], scale: number): CardCornersCheck {
  const scaled = points.map(({ x, y }) => ({ x: x / scale, y: y / scale }));
  if (scaled.some(({ x, y }) => ![x, y].every((v) => Number.isFinite(v) && v >= 0 && v <= 1)))
    return { rejected: "outside" };
  const quad = orderCorners(scaled);
  if (!isConvexQuad(quad)) return { rejected: "not_convex" };
  if (quadArea(quad) < MIN_CARD_AREA_RATIO) return { rejected: "too_small" };
  return { quad };
}

export function parseCardCorners(value: unknown, scale = CARD_CORNER_SCALE): Quad | null {
  const parsed = z.array(cornerSchema).length(4).safeParse(value);
  if (!parsed.success) return null;
  const check = checkCardCorners(parsed.data, scale);
  return "quad" in check ? check.quad : null;
}

const AXES = [
  ["x", "horizontal", "left edge", "right edge"],
  ["y", "vertical", "top edge", "bottom edge"],
] as const;

export const CORNER_ESTIMATE_STEP = 2;

export const MAX_CORNER_SPREAD = 50;

const NAME_MAX_LENGTH = 100;
const AFFILIATION_MAX_LENGTH = 200;

function cornerFieldName(corner: CardCornerName, axis: "x" | "y"): string {
  return `corner_${corner}_${axis}`;
}

function cornerFields(): Record<string, ClairicField> {
  const fields: Record<string, ClairicField> = {};
  for (const corner of CARD_CORNERS) {
    const label = corner.replace("_", "-");
    for (const [axis, direction, zero, full] of AXES) {
      fields[cornerFieldName(corner, axis)] = {
        type: "estimate",
        min: 0,
        max: CARD_CORNER_SCALE,
        step: CORNER_ESTIMATE_STEP,
        instructions: `The ${direction} position of the ${label} corner of the business card paper itself, not of its printed content, on a scale where 0 is the ${zero} of the image and ${CARD_CORNER_SCALE} is the ${full} of the image.`,
      };
    }
  }
  return fields;
}

export function cardOcrRequest(image: string): ClairicRequest {
  return {
    model: CLAIRIC_MODEL,
    images: [clairicImageFromDataUrl(image)],
    fields: {
      name: {
        type: "text",
        maxLength: NAME_MAX_LENGTH,
        instructions:
          "The full name of the person on this business card, exactly as printed, with a single space between family name and given name. Null if the image is not a business card.",
      },
      affiliation: {
        type: "text",
        maxLength: AFFILIATION_MAX_LENGTH,
        instructions:
          "The company name, department and job title on this business card, in this order, separated by single spaces. Null if the image is not a business card.",
      },
      ...cornerFields(),
    },
  };
}

function textAnswer(answer: ClairicAnswer | undefined): string {
  return typeof answer?.value === "string" ? answer.value : "";
}

export type CardCornersReport = {
  corners: CornerEstimate[];
  maxSpread: number | null;
  rejected: CardCornersRejection | null;
};

function axisEstimate(answer: ClairicAnswer | undefined): AxisEstimate | null {
  if (!answer) return null;
  const median = answer.median ?? answer.value;
  const { p10, p90 } = answer;
  if (typeof median !== "number" || p10 === undefined || p90 === undefined) return null;
  return { median, p10, p90 };
}

function spread(axis: AxisEstimate): number {
  return axis.p90 - axis.p10;
}

function readCardCorners(answers: ClairicOutput["answers"]): {
  quad: Quad | null;
  report: CardCornersReport;
} {
  const corners = CARD_CORNERS.map((corner) => ({
    corner,
    x: axisEstimate(answers[cornerFieldName(corner, "x")]),
    y: axisEstimate(answers[cornerFieldName(corner, "y")]),
  }));
  const points: Point[] = [];
  const spreads: number[] = [];
  for (const { x, y } of corners) {
    if (x) spreads.push(spread(x));
    if (y) spreads.push(spread(y));
    if (x && y) points.push({ x: x.median, y: y.median });
  }
  const maxSpread = spreads.length > 0 ? Math.max(...spreads) : null;
  const result = (quad: Quad | null, rejected: CardCornersRejection | null) => ({
    quad,
    report: { corners, maxSpread, rejected },
  });
  if (points.length < CARD_CORNERS.length) return result(null, "missing");
  if (maxSpread === null || maxSpread > MAX_CORNER_SPREAD) return result(null, "spread");
  const check = checkCardCorners(points, CARD_CORNER_SCALE);
  return "quad" in check ? result(check.quad, null) : result(null, check.rejected);
}

export type CardOcrLog = {
  model: typeof CARD_OCR_MODEL;
  truncated: boolean;
  passes: number | undefined;
  inputTokens: number;
  cornersUsed: boolean;
  cornersRejected: CardCornersRejection | null;
  maxCornerSpread: number | null;
  corners: CornerEstimate[];
  failures: string[];
};

export function readCardOcrOutput(output: ClairicOutput): {
  reading: CardReading | null;
  log: CardOcrLog;
} {
  const { answers, truncated, usage } = output;
  const { quad, report } = readCardCorners(answers);
  const reading = {
    name: normalize(textAnswer(answers.name), NAME_MAX_LENGTH),
    affiliation: normalize(textAnswer(answers.affiliation), AFFILIATION_MAX_LENGTH),
    corners: quad,
    estimates: report.corners.some(({ x, y }) => x || y)
      ? { corners: report.corners, rejected: report.rejected }
      : null,
  };
  return {
    reading: reading.name || reading.affiliation || reading.corners ? reading : null,
    log: {
      model: CARD_OCR_MODEL,
      truncated,
      passes: usage.passes,
      inputTokens: usage.input_tokens,
      cornersUsed: quad !== null,
      cornersRejected: report.rejected,
      maxCornerSpread: report.maxSpread,
      corners: report.corners,
      failures: Object.entries(answers).flatMap(([name, { failure_reason }]) =>
        failure_reason ? [`${name}: ${failure_reason}`] : [],
      ),
    },
  };
}

function normalize(value: string, maxLength: number): string {
  return value.replace(/\s+/g, " ").trim().slice(0, maxLength);
}

export function parseCardOcrResponse(
  response: unknown,
  scale = CARD_CORNER_SCALE,
): CardReading | null {
  const parsed = cardReadingSchema.safeParse(response);
  if (!parsed.success) return null;
  const reading = {
    name: normalize(parsed.data.name, NAME_MAX_LENGTH),
    affiliation: normalize(parsed.data.affiliation, AFFILIATION_MAX_LENGTH),
    corners: parseCardCorners(parsed.data.corners, scale),
    estimates: parsed.data.estimates ?? null,
  };
  return reading.name || reading.affiliation || reading.corners ? reading : null;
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
