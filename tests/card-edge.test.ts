import { describe, expect, it } from "vite-plus/test";
import type { Pixels, Point, Quad } from "../src/card-crop";
import { refineCardQuad } from "../src/card-edge";

const width = 640;
const height = 480;

const card: Quad = [
  { x: 112.3, y: 96.8 },
  { x: 521.6, y: 131.2 },
  { x: 503.4, y: 382.7 },
  { x: 95.1, y: 349.5 },
];

const ocrGuess: Quad = [
  { x: 98, y: 108 },
  { x: 534, y: 118 },
  { x: 491, y: 396 },
  { x: 106, y: 338 },
];

function random(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

function inside(quad: Quad, { x, y }: Point): boolean {
  for (let i = 0; i < 4; i++) {
    const a = quad[i]!;
    const b = quad[(i + 1) % 4]!;
    if ((b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x) < 0) return false;
  }
  return true;
}

type Scene = {
  card: Quad | null;
  paper: (x: number, y: number) => number;
  background: (x: number, y: number) => number;
  noise: number;
};

function woodGrain(x: number, y: number): number {
  return 120 + 22 * Math.sin(y * 0.35 + 4 * Math.sin(x * 0.015)) + 8 * Math.sin(x * 0.9 + y * 0.05);
}

const whitePaper = () => 232;

function render({ card, paper, background, noise }: Scene): Pixels {
  const next = random(42);
  const data = new Uint8ClampedArray(width * height * 4);
  const offsets = [0.25, 0.75];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let sum = 0;
      for (const dy of offsets) {
        for (const dx of offsets) {
          const p = { x: x + dx, y: y + dy };
          sum += card && inside(card, p) ? paper(p.x, p.y) : background(p.x, p.y);
        }
      }
      const value = sum / 4 + (next() - 0.5) * 2 * noise;
      data.set([value, value * 0.95, value * 0.85, 255], (y * width + x) * 4);
    }
  }
  return { data, width, height };
}

function expectNear(actual: Quad, expected: Quad, tolerance: number) {
  actual.forEach((p, i) => {
    expect(Math.hypot(p.x - expected[i]!.x, p.y - expected[i]!.y)).toBeLessThanOrEqual(tolerance);
  });
}

describe("名刺の縁に四隅を合わせ込む", () => {
  it("木目とノイズのある背景に傾いて置かれた名刺でも、ずれた四隅を縁に合わせる", () => {
    const pixels = render({ card, paper: whitePaper, background: woodGrain, noise: 18 });
    expectNear(refineCardQuad(pixels, ocrGuess), card, 1.5);
  });

  it("明るい机に置かれた暗い色の名刺でも、縁に合わせる", () => {
    const pixels = render({ card, paper: () => 45, background: () => 200, noise: 12 });
    expectNear(refineCardQuad(pixels, ocrGuess), card, 1.5);
  });

  it("縁の近くに文字がある名刺でも、文字ではなく紙の縁に合わせる", () => {
    const text = (x: number, y: number) => {
      const row = Math.floor(y / 14) % 2 === 0;
      const glyph = Math.floor(x / 7) % 3 !== 0;
      return row && glyph ? 40 : 232;
    };
    const textNearEdges = (x: number, y: number) => {
      const inner: Quad = [
        { x: card[0].x + 14, y: card[0].y + 14 },
        { x: card[1].x - 14, y: card[1].y + 14 },
        { x: card[2].x - 14, y: card[2].y - 14 },
        { x: card[3].x + 14, y: card[3].y - 14 },
      ];
      return inside(inner, { x, y }) ? text(x, y) : 232;
    };
    const pixels = render({ card, paper: textNearEdges, background: woodGrain, noise: 10 });
    expectNear(refineCardQuad(pixels, ocrGuess), card, 1.5);
  });

  it("名刺の影が机に落ちていても、影ではなく紙の縁に合わせる", () => {
    const shadow: Quad = card.map(({ x, y }) => ({ x: x + 7, y: y + 9 })) as unknown as Quad;
    const shaded = (x: number, y: number) =>
      inside(shadow, { x, y }) ? woodGrain(x, y) * 0.55 : woodGrain(x, y);
    const pixels = render({ card, paper: whitePaper, background: shaded, noise: 12 });
    expectNear(refineCardQuad(pixels, ocrGuess), card, 1.5);
  });

  it("縁が写っていなければ、OCR の四隅をそのまま使う", () => {
    const pixels = render({ card: null, paper: whitePaper, background: woodGrain, noise: 18 });
    expect(refineCardQuad(pixels, ocrGuess)).toEqual(ocrGuess);
  });

  it("縁が探す範囲の外にあれば、OCR の四隅をそのまま使う", () => {
    const far: Quad = [
      { x: 30, y: 30 },
      { x: 610, y: 30 },
      { x: 610, y: 450 },
      { x: 30, y: 450 },
    ];
    const pixels = render({ card: far, paper: whitePaper, background: () => 90, noise: 4 });
    const small: Quad = [
      { x: 200, y: 180 },
      { x: 440, y: 180 },
      { x: 440, y: 300 },
      { x: 200, y: 300 },
    ];
    expect(refineCardQuad(pixels, small)).toEqual(small);
  });

  it("一辺だけ縁がはっきりしなければ、その辺は OCR の位置のまま、ほかの辺を合わせる", () => {
    const fadedBottom = (x: number, y: number) => (y > 300 ? 232 : woodGrain(x, y));
    const level: Quad = [
      { x: 100.4, y: 100.6 },
      { x: 540.2, y: 100.6 },
      { x: 540.2, y: 400 },
      { x: 100.4, y: 400 },
    ];
    const guess: Quad = [
      { x: 90, y: 110 },
      { x: 550, y: 110 },
      { x: 550, y: 390 },
      { x: 90, y: 390 },
    ];
    const pixels = render({ card: level, paper: whitePaper, background: fadedBottom, noise: 6 });
    expectNear(
      refineCardQuad(pixels, guess),
      [
        { x: 100.4, y: 100.6 },
        { x: 540.2, y: 100.6 },
        { x: 540.2, y: 390 },
        { x: 100.4, y: 390 },
      ],
      1.5,
    );
  });
});
