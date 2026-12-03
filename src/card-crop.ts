export type Point = { x: number; y: number };

export type Quad = readonly [Point, Point, Point, Point];

export type Pixels = { data: Uint8ClampedArray<ArrayBuffer>; width: number; height: number };

export type Size = { width: number; height: number };

const MIN_CARD_AREA_RATIO = 0.08;

const MAX_CARD_AREA_RATIO = 0.97;

const EDGE_INSET_RATIO = 0.01;

export function fullQuad({ width, height }: Size): Quad {
  return [
    { x: 0, y: 0 },
    { x: width, y: 0 },
    { x: width, y: height },
    { x: 0, y: height },
  ];
}

export function grayscale({ data, width, height }: Pixels): Uint8Array {
  const gray = new Uint8Array(width * height);
  for (let i = 0; i < gray.length; i++) {
    const o = i * 4;
    gray[i] = (data[o]! * 77 + data[o + 1]! * 150 + data[o + 2]! * 29) >> 8;
  }
  return gray;
}

export function otsuThreshold(gray: Uint8Array): number {
  const histogram = new Array<number>(256).fill(0);
  for (const value of gray) histogram[value]! += 1;
  const total = gray.length;
  let sumAll = 0;
  for (let v = 0; v < 256; v++) sumAll += v * histogram[v]!;
  let sumBelow = 0;
  let countBelow = 0;
  let best = 0;
  let bestVariance = -1;
  for (let t = 0; t < 256; t++) {
    countBelow += histogram[t]!;
    if (countBelow === 0) continue;
    const countAbove = total - countBelow;
    if (countAbove === 0) break;
    sumBelow += t * histogram[t]!;
    const meanBelow = sumBelow / countBelow;
    const meanAbove = (sumAll - sumBelow) / countAbove;
    const variance = countBelow * countAbove * (meanBelow - meanAbove) ** 2;
    if (variance > bestVariance) {
      bestVariance = variance;
      best = t;
    }
  }
  return best;
}

function componentAt(mask: Uint8Array, width: number, height: number, start: number): number[] {
  const component: number[] = [];
  if (!mask[start]) return component;
  const seen = new Uint8Array(mask.length);
  const stack = [start];
  seen[start] = 1;
  while (stack.length > 0) {
    const index = stack.pop()!;
    component.push(index);
    const x = index % width;
    const y = (index - x) / width;
    const neighbors = [
      x > 0 ? index - 1 : -1,
      x < width - 1 ? index + 1 : -1,
      y > 0 ? index - width : -1,
      y < height - 1 ? index + width : -1,
    ];
    for (const next of neighbors) {
      if (next < 0 || seen[next] || !mask[next]) continue;
      seen[next] = 1;
      stack.push(next);
    }
  }
  return component;
}

function cornersOf(component: readonly number[], width: number): Quad {
  let tl = { x: 0, y: 0, score: Infinity };
  let br = { x: 0, y: 0, score: -Infinity };
  let tr = { x: 0, y: 0, score: -Infinity };
  let bl = { x: 0, y: 0, score: Infinity };
  for (const index of component) {
    const x = index % width;
    const y = (index - x) / width;
    if (x + y < tl.score) tl = { x, y, score: x + y };
    if (x + y > br.score) br = { x: x + 1, y: y + 1, score: x + y };
    if (x - y > tr.score) tr = { x: x + 1, y, score: x - y };
    if (x - y < bl.score) bl = { x, y: y + 1, score: x - y };
  }
  return [
    { x: tl.x, y: tl.y },
    { x: tr.x, y: tr.y },
    { x: br.x, y: br.y },
    { x: bl.x, y: bl.y },
  ];
}

export function quadArea(quad: Quad): number {
  let area = 0;
  for (let i = 0; i < 4; i++) {
    const a = quad[i]!;
    const b = quad[(i + 1) % 4]!;
    area += a.x * b.y - b.x * a.y;
  }
  return Math.abs(area) / 2;
}

export function isConvexQuad(quad: Quad): boolean {
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const a = quad[i]!;
    const b = quad[(i + 1) % 4]!;
    const c = quad[(i + 2) % 4]!;
    const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (cross === 0) return false;
    if (sign === 0) sign = Math.sign(cross);
    else if (Math.sign(cross) !== sign) return false;
  }
  return true;
}

function touchesAllEdges(component: readonly number[], width: number, height: number): boolean {
  let left = false;
  let right = false;
  let top = false;
  let bottom = false;
  for (const index of component) {
    const x = index % width;
    const y = (index - x) / width;
    if (x === 0) left = true;
    if (x === width - 1) right = true;
    if (y === 0) top = true;
    if (y === height - 1) bottom = true;
  }
  return left && right && top && bottom;
}

export function detectCardQuad(gray: Uint8Array, width: number, height: number): Quad | null {
  const threshold = otsuThreshold(gray);
  const center = Math.floor(height / 2) * width + Math.floor(width / 2);
  const imageArea = width * height;
  const candidates: Quad[] = [];
  for (const bright of [true, false]) {
    const mask = Uint8Array.from(gray, (value) =>
      Number(bright ? value > threshold : value <= threshold),
    );
    const component = componentAt(mask, width, height, center);
    if (component.length === 0 || touchesAllEdges(component, width, height)) continue;
    const quad = cornersOf(component, width);
    const ratio = quadArea(quad) / imageArea;
    if (ratio < MIN_CARD_AREA_RATIO || ratio > MAX_CARD_AREA_RATIO) continue;
    if (!isConvexQuad(quad)) continue;
    candidates.push(insetQuad(quad, EDGE_INSET_RATIO));
  }
  return candidates[0] ?? null;
}

export function insetQuad(quad: Quad, ratio: number): Quad {
  const cx = quad.reduce((sum, p) => sum + p.x, 0) / 4;
  const cy = quad.reduce((sum, p) => sum + p.y, 0) / 4;
  return quad.map((p) => ({
    x: p.x + (cx - p.x) * ratio,
    y: p.y + (cy - p.y) * ratio,
  })) as unknown as Quad;
}

export function scaleQuad(quad: Quad, factor: number): Quad {
  return quad.map((p) => ({ x: p.x * factor, y: p.y * factor })) as unknown as Quad;
}

function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function croppedSize(quad: Quad, maxEdge: number): Size {
  const [tl, tr, br, bl] = quad;
  const width = Math.max(distance(tl, tr), distance(bl, br));
  const height = Math.max(distance(tl, bl), distance(tr, br));
  const scale = Math.min(1, maxEdge / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

function solve(matrix: number[][], vector: number[]): number[] {
  const n = vector.length;
  const a = matrix.map((row, i) => [...row, vector[i]!]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let row = col + 1; row < n; row++) {
      if (Math.abs(a[row]![col]!) > Math.abs(a[pivot]![col]!)) pivot = row;
    }
    [a[col], a[pivot]] = [a[pivot]!, a[col]!];
    const p = a[col]![col]!;
    if (Math.abs(p) < 1e-12) throw new Error("singular matrix");
    for (let row = 0; row < n; row++) {
      if (row === col) continue;
      const factor = a[row]![col]! / p;
      for (let k = col; k <= n; k++) a[row]![k]! -= factor * a[col]![k]!;
    }
  }
  return a.map((row, i) => row[n]! / row[i]!);
}

export type Homography = readonly number[];

export function homography(from: Quad, to: Quad): Homography {
  const matrix: number[][] = [];
  const vector: number[] = [];
  for (let i = 0; i < 4; i++) {
    const { x, y } = from[i]!;
    const { x: u, y: v } = to[i]!;
    matrix.push([x, y, 1, 0, 0, 0, -u * x, -u * y]);
    vector.push(u);
    matrix.push([0, 0, 0, x, y, 1, -v * x, -v * y]);
    vector.push(v);
  }
  return [...solve(matrix, vector), 1];
}

export function applyHomography(h: Homography, { x, y }: Point): Point {
  const w = h[6]! * x + h[7]! * y + h[8]!;
  return { x: (h[0]! * x + h[1]! * y + h[2]!) / w, y: (h[3]! * x + h[4]! * y + h[5]!) / w };
}

export function warpQuad(source: Pixels, quad: Quad, size: Size): Pixels {
  const { width, height } = size;
  const toSource = homography(fullQuad(size), quad);
  const out = new Uint8ClampedArray(width * height * 4);
  const maxX = source.width - 1;
  const maxY = source.height - 1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const p = applyHomography(toSource, { x: x + 0.5, y: y + 0.5 });
      const sx = Math.min(maxX, Math.max(0, p.x - 0.5));
      const sy = Math.min(maxY, Math.max(0, p.y - 0.5));
      const x0 = Math.floor(sx);
      const y0 = Math.floor(sy);
      const x1 = Math.min(maxX, x0 + 1);
      const y1 = Math.min(maxY, y0 + 1);
      const fx = sx - x0;
      const fy = sy - y0;
      const o = (y * width + x) * 4;
      for (let c = 0; c < 4; c++) {
        const top =
          source.data[(y0 * source.width + x0) * 4 + c]! * (1 - fx) +
          source.data[(y0 * source.width + x1) * 4 + c]! * fx;
        const bottom =
          source.data[(y1 * source.width + x0) * 4 + c]! * (1 - fx) +
          source.data[(y1 * source.width + x1) * 4 + c]! * fx;
        out[o + c] = top * (1 - fy) + bottom * fy;
      }
    }
  }
  return { data: out, width, height };
}

export function clampPoint(point: Point, { width, height }: Size): Point {
  return {
    x: Math.min(width, Math.max(0, point.x)),
    y: Math.min(height, Math.max(0, point.y)),
  };
}
