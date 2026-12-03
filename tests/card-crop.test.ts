import { describe, expect, it } from "vite-plus/test";
import {
  applyHomography,
  croppedSize,
  detectCardQuad,
  fullQuad,
  homography,
  isConvexQuad,
  otsuThreshold,
  warpQuad,
  type Point,
  type Quad,
} from "../src/card-crop";

function inside(quad: Quad, { x, y }: Point): boolean {
  for (let i = 0; i < 4; i++) {
    const a = quad[i]!;
    const b = quad[(i + 1) % 4]!;
    if ((b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x) < 0) return false;
  }
  return true;
}

function photoOf(
  width: number,
  height: number,
  card: Quad | null,
  background: number,
  paper = 235,
) {
  const gray = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const onCard = card !== null && inside(card, { x: x + 0.5, y: y + 0.5 });
      gray[y * width + x] = onCard ? paper : background;
    }
  }
  return gray;
}

function near(actual: Point, expected: Point, tolerance: number) {
  expect(Math.abs(actual.x - expected.x)).toBeLessThanOrEqual(tolerance);
  expect(Math.abs(actual.y - expected.y)).toBeLessThanOrEqual(tolerance);
}

const tilted: Quad = [
  { x: 40, y: 50 },
  { x: 190, y: 30 },
  { x: 205, y: 125 },
  { x: 55, y: 150 },
];

describe("detectCardQuad", () => {
  it("暗い机に置いた明るい名刺の四隅を、左上から時計回りに見つける", () => {
    const quad = detectCardQuad(photoOf(240, 180, tilted, 60), 240, 180);
    expect(quad).not.toBeNull();
    quad!.forEach((corner, i) => near(corner, tilted[i]!, 3));
  });

  it("白い机に置いた濃い色の名刺も見つける", () => {
    const quad = detectCardQuad(photoOf(240, 180, tilted, 230, 40), 240, 180);
    expect(quad).not.toBeNull();
    quad!.forEach((corner, i) => near(corner, tilted[i]!, 3));
  });

  it("名刺と背景の区別がつかなければ、外れた枠を返さずに null にする", () => {
    expect(detectCardQuad(photoOf(240, 180, null, 200), 240, 180)).toBeNull();
  });

  it("写真の中央に小さすぎるものしか写っていなければ、名刺とみなさない", () => {
    const speck: Quad = [
      { x: 115, y: 85 },
      { x: 125, y: 85 },
      { x: 125, y: 95 },
      { x: 115, y: 95 },
    ];
    expect(detectCardQuad(photoOf(240, 180, speck, 60), 240, 180)).toBeNull();
  });
});

describe("otsuThreshold", () => {
  it("二つの明るさの間でしきい値を選ぶ", () => {
    const t = otsuThreshold(Uint8Array.from([...Array(50).fill(30), ...Array(50).fill(220)]));
    expect(t).toBeGreaterThanOrEqual(30);
    expect(t).toBeLessThan(220);
  });
});

describe("台形補正", () => {
  it("切り抜いた長方形の四隅が、指定した四隅に対応する", () => {
    const size = { width: 300, height: 180 };
    const h = homography(fullQuad(size), tilted);
    fullQuad(size).forEach((corner, i) => near(applyHomography(h, corner), tilted[i]!, 1e-6));
  });

  it("名刺の向きのまま、長い辺に合わせた大きさにし、上限を超えれば縮める", () => {
    expect(croppedSize(fullQuad({ width: 910, height: 550 }), 1280)).toEqual({
      width: 910,
      height: 550,
    });
    expect(croppedSize(fullQuad({ width: 2560, height: 1600 }), 1280)).toEqual({
      width: 1280,
      height: 800,
    });
  });

  it("切り抜いた画像には、枠の内側だけが写る", () => {
    const width = 240;
    const height = 180;
    const gray = photoOf(width, height, tilted, 60);
    const data = new Uint8ClampedArray(width * height * 4);
    gray.forEach((value, i) => data.set([value, value, value, 255], i * 4));
    const out = warpQuad({ data, width, height }, tilted, { width: 150, height: 95 });
    const values = [];
    for (let i = 0; i < out.data.length; i += 4) values.push(out.data[i]!);
    const dark = values.filter((v) => v < 150).length;
    expect(dark / values.length).toBeLessThan(0.03);
  });

  it("交差した枠は凸でないとみなす", () => {
    const [a, b, c, d] = tilted;
    expect(isConvexQuad(tilted)).toBe(true);
    expect(isConvexQuad([a, c, b, d])).toBe(false);
  });
});
