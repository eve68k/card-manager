import {
  clampPoint,
  isConvexQuad,
  quadArea,
  type Pixels,
  type Point,
  type Quad,
} from "./card-crop";

const SAMPLES_PER_SIDE = 40;
const SAMPLE_MARGIN = 0.1;
const TANGENT_SPREAD = 2;
const MIN_SEARCH = 6;
const SEARCH_RATIO_OF_IMAGE = 0.05;
const MAX_SEARCH_RATIO_OF_SIDE = 0.25;
const INLIER_DISTANCE = 1.5;
const MIN_INLIER_RATIO = 0.65;
const MIN_EDGE_CONTRAST = 6;
const PEAKS_PER_POLARITY = 3;
const AREA_RATIO_RANGE = [0.7, 1.4] as const;
const IMAGE_OVERSHOOT = 2;

type Line = { point: Point; direction: Point };

type EdgeHit = { t: number; s: number; strength: number; polarity: number };

function luminance({ data, width }: Pixels, x: number, y: number): number {
  const o = (y * width + x) * 4;
  return 0.299 * data[o]! + 0.587 * data[o + 1]! + 0.114 * data[o + 2]!;
}

function sampleLuminance(pixels: Pixels, { x, y }: Point): number | null {
  const sx = x - 0.5;
  const sy = y - 0.5;
  if (sx < 0 || sy < 0 || sx > pixels.width - 1 || sy > pixels.height - 1) return null;
  const x0 = Math.floor(sx);
  const y0 = Math.floor(sy);
  const x1 = Math.min(pixels.width - 1, x0 + 1);
  const y1 = Math.min(pixels.height - 1, y0 + 1);
  const fx = sx - x0;
  const fy = sy - y0;
  const top = luminance(pixels, x0, y0) * (1 - fx) + luminance(pixels, x1, y0) * fx;
  const bottom = luminance(pixels, x0, y1) * (1 - fx) + luminance(pixels, x1, y1) * fx;
  return top * (1 - fy) + bottom * fy;
}

function add(a: Point, b: Point, scale = 1): Point {
  return { x: a.x + b.x * scale, y: a.y + b.y * scale };
}

function profileAcross(
  pixels: Pixels,
  origin: Point,
  tangent: Point,
  normal: Point,
  reach: number,
): (number | null)[] {
  const profile: (number | null)[] = [];
  for (let s = -reach; s <= reach; s++) {
    let sum = 0;
    let count = 0;
    for (let k = -TANGENT_SPREAD; k <= TANGENT_SPREAD; k++) {
      const value = sampleLuminance(pixels, add(add(origin, normal, s), tangent, k));
      if (value === null) continue;
      sum += value;
      count++;
    }
    profile.push(count === 0 ? null : sum / count);
  }
  return profile;
}

function edgePeaks(profile: (number | null)[], reach: number, t: number): EdgeHit[] {
  const steps: (number | null)[] = profile.map((_, i) => {
    const values = [profile[i - 2], profile[i - 1], profile[i + 1], profile[i + 2]];
    if (values.some((v) => v === null || v === undefined)) return null;
    const [inner2, inner1, outer1, outer2] = values as number[];
    return (inner1! + inner2! - outer1! - outer2!) / 2;
  });
  const peaks: EdgeHit[] = [];
  for (let i = 1; i < steps.length - 1; i++) {
    const left = steps[i - 1];
    const center = steps[i];
    const right = steps[i + 1];
    if (typeof left !== "number" || typeof center !== "number" || typeof right !== "number")
      continue;
    const polarity = Math.sign(center);
    const strength = Math.abs(center);
    if (strength < MIN_EDGE_CONTRAST) continue;
    if (polarity * left > strength || polarity * right >= strength) continue;
    const curvature = left - 2 * center + right;
    const offset =
      curvature === 0 ? 0 : Math.max(-0.5, Math.min(0.5, (left - right) / (2 * curvature)));
    peaks.push({ t, s: i + offset - reach, strength, polarity });
  }
  return [1, -1].flatMap((polarity) =>
    peaks
      .filter((peak) => peak.polarity === polarity)
      .sort((a, b) => b.strength - a.strength)
      .slice(0, PEAKS_PER_POLARITY),
  );
}

type OffsetFit = { a: number; b: number; support: number; strength: number };

function inliersOf(hits: EdgeHit[], polarity: number, a: number, b: number): EdgeHit[] {
  const scale = Math.hypot(1, b);
  const closest = new Map<number, { hit: EdgeHit; distance: number }>();
  for (const hit of hits) {
    if (hit.polarity !== polarity) continue;
    const distance = Math.abs(hit.s - (a + b * hit.t)) / scale;
    if (distance > INLIER_DISTANCE) continue;
    const current = closest.get(hit.t);
    if (!current || distance < current.distance) closest.set(hit.t, { hit, distance });
  }
  return [...closest.values()].map(({ hit }) => hit);
}

function isBetter(fit: Omit<OffsetFit, "a" | "b">, best: Omit<OffsetFit, "a" | "b"> | null) {
  if (!best) return true;
  if (fit.support !== best.support) return fit.support > best.support;
  return fit.strength > best.strength;
}

function fitOffsets(hits: EdgeHit[], sampleCount: number): OffsetFit | null {
  let best: { inliers: EdgeHit[]; support: number; strength: number } | null = null;
  for (let i = 0; i < hits.length; i++) {
    for (let j = i + 1; j < hits.length; j++) {
      const p = hits[i]!;
      const q = hits[j]!;
      if (q.t === p.t || q.polarity !== p.polarity) continue;
      const b = (q.s - p.s) / (q.t - p.t);
      const a = p.s - b * p.t;
      const inliers = inliersOf(hits, p.polarity, a, b);
      const candidate = {
        inliers,
        support: inliers.length,
        strength: inliers.reduce((sum, h) => sum + h.strength, 0),
      };
      if (isBetter(candidate, best)) best = candidate;
    }
  }
  if (!best || best.support < sampleCount * MIN_INLIER_RATIO) return null;
  const n = best.inliers.length;
  const mt = best.inliers.reduce((sum, h) => sum + h.t, 0) / n;
  const ms = best.inliers.reduce((sum, h) => sum + h.s, 0) / n;
  const stt = best.inliers.reduce((sum, h) => sum + (h.t - mt) ** 2, 0);
  const sts = best.inliers.reduce((sum, h) => sum + (h.t - mt) * (h.s - ms), 0);
  const b = stt === 0 ? 0 : sts / stt;
  return { a: ms - b * mt, b, support: best.support, strength: best.strength };
}

function findSideLine(pixels: Pixels, from: Point, to: Point, reach: number): Line | null {
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  if (length === 0) return null;
  const tangent = { x: (to.x - from.x) / length, y: (to.y - from.y) / length };
  const normal = { x: tangent.y, y: -tangent.x };
  const hits: EdgeHit[] = [];
  for (let i = 0; i < SAMPLES_PER_SIDE; i++) {
    const t = length * (SAMPLE_MARGIN + ((1 - 2 * SAMPLE_MARGIN) * i) / (SAMPLES_PER_SIDE - 1));
    const origin = add(from, tangent, t);
    hits.push(...edgePeaks(profileAcross(pixels, origin, tangent, normal, reach), reach, t));
  }
  const fit = fitOffsets(hits, SAMPLES_PER_SIDE);
  if (!fit) return null;
  const { a, b } = fit;
  const start = add(from, normal, a);
  const end = add(add(from, tangent, length), normal, a + b * length);
  return { point: start, direction: { x: end.x - start.x, y: end.y - start.y } };
}

function intersect(p: Line, q: Line): Point | null {
  const det = p.direction.x * q.direction.y - p.direction.y * q.direction.x;
  if (Math.abs(det) < 1e-9) return null;
  const dx = q.point.x - p.point.x;
  const dy = q.point.y - p.point.y;
  const u = (dx * q.direction.y - dy * q.direction.x) / det;
  return add(p.point, p.direction, u);
}

function sideLine(from: Point, to: Point): Line {
  return { point: from, direction: { x: to.x - from.x, y: to.y - from.y } };
}

export function refineCardQuad(pixels: Pixels, quad: Quad): Quad {
  const shortestSide = Math.min(
    ...quad.map((p, i) => {
      const q = quad[(i + 1) % 4]!;
      return Math.hypot(q.x - p.x, q.y - p.y);
    }),
  );
  const reach = Math.round(
    Math.min(
      Math.max(MIN_SEARCH, SEARCH_RATIO_OF_IMAGE * Math.max(pixels.width, pixels.height)),
      MAX_SEARCH_RATIO_OF_SIDE * shortestSide,
    ),
  );
  if (reach < MIN_SEARCH) return quad;

  const found = quad.map((from, i) => findSideLine(pixels, from, quad[(i + 1) % 4]!, reach));
  if (found.every((line) => line === null)) return quad;
  const lines = found.map((line, i) => line ?? sideLine(quad[i]!, quad[(i + 1) % 4]!));
  const corners = quad.map((_, i) => intersect(lines[(i + 3) % 4]!, lines[i]!));
  if (corners.some((c) => c === null)) return quad;
  const refined = corners as unknown as Quad;

  const movedTooFar = refined.some(
    (c, i) => Math.hypot(c.x - quad[i]!.x, c.y - quad[i]!.y) > reach * 2,
  );
  const outside = refined.some(
    ({ x, y }) =>
      x < -IMAGE_OVERSHOOT ||
      y < -IMAGE_OVERSHOOT ||
      x > pixels.width + IMAGE_OVERSHOOT ||
      y > pixels.height + IMAGE_OVERSHOOT,
  );
  const areaRatio = quadArea(refined) / quadArea(quad);
  if (
    movedTooFar ||
    outside ||
    !isConvexQuad(refined) ||
    areaRatio < AREA_RATIO_RANGE[0] ||
    areaRatio > AREA_RATIO_RANGE[1]
  )
    return quad;
  return refined.map((c) => clampPoint(c, pixels)) as unknown as Quad;
}
