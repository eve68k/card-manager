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

const CARD_CORNERS = [
  ["top_left", "top-left"],
  ["top_right", "top-right"],
  ["bottom_right", "bottom-right"],
  ["bottom_left", "bottom-left"],
] as const;

const AXES = [
  ["x", "horizontal", "left edge", "right edge"],
  ["y", "vertical", "top edge", "bottom edge"],
] as const;

export const MIN_CORNER_CONFIDENCE = 0.1;

const NAME_MAX_LENGTH = 100;
const AFFILIATION_MAX_LENGTH = 200;

function cornerFieldName(corner: string, axis: string): string {
  return `corner_${corner}_${axis}`;
}

function cornerFields(): Record<string, ClairicField> {
  const fields: Record<string, ClairicField> = {};
  for (const [corner, label] of CARD_CORNERS) {
    for (const [axis, direction, zero, full] of AXES) {
      fields[cornerFieldName(corner, axis)] = {
        type: "number",
        integer: true,
        minimum: 0,
        maximum: CARD_CORNER_SCALE,
        instructions: `The ${direction} position of the ${label} corner of the business card paper itself, not of its printed content, on a scale where 0 is the ${zero} of the image and ${CARD_CORNER_SCALE} is the ${full} of the image. Null if that corner is not visible.`,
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

function cornerValue(answer: ClairicAnswer | undefined): number | null {
  if (!answer || answer.valid === false) return null;
  if (typeof answer.value !== "number") return null;
  if ((answer.confidence ?? 0) < MIN_CORNER_CONFIDENCE) return null;
  return answer.value;
}

function cornerPoints(answers: ClairicOutput["answers"]): Point[] | null {
  const points: Point[] = [];
  for (const [corner] of CARD_CORNERS) {
    const x = cornerValue(answers[cornerFieldName(corner, "x")]);
    const y = cornerValue(answers[cornerFieldName(corner, "y")]);
    if (x === null || y === null) return null;
    points.push({ x, y });
  }
  return points;
}

export function cornerConfidences(answers: ClairicOutput["answers"]): number[] {
  return CARD_CORNERS.flatMap(([corner]) =>
    AXES.map(([axis]) => answers[cornerFieldName(corner, axis)]?.confidence ?? 0),
  );
}

export function parseCardOcrAnswers({ answers }: ClairicOutput): CardReading | null {
  return parseCardOcrResponse({
    name: textAnswer(answers.name),
    affiliation: textAnswer(answers.affiliation),
    corners: cornerPoints(answers),
  });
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
