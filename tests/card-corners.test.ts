import { describe, expect, it, vi } from "vite-plus/test";
import type { Point, Quad } from "../src/card-crop";
import {
  CORNER_MOSAIC_SIZE,
  CORNER_TILE_SIZE,
  cardCornerRequest,
  cornerTile,
  cornerWindows,
  fitCorners,
  parseCardCornerCompletion,
  parseCardCornerResponse,
  refineCorners,
  type CornerWindow,
} from "../src/card-corners";

const image = { width: 1280, height: 960 };

const rough: Quad = [
  { x: 300, y: 250 },
  { x: 1000, y: 280 },
  { x: 980, y: 720 },
  { x: 280, y: 700 },
];

const truth: Quad = [
  { x: 288.4, y: 262.7 },
  { x: 1011.3, y: 271.9 },
  { x: 969.6, y: 731.2 },
  { x: 291.8, y: 689.5 },
];

function toMosaic(point: Point, index: number, window: CornerWindow): Point {
  const tile = cornerTile(index);
  return {
    x: (tile.x + ((point.x - window.x) / window.size) * CORNER_TILE_SIZE) / CORNER_MOSAIC_SIZE,
    y: (tile.y + ((point.y - window.y) / window.size) * CORNER_TILE_SIZE) / CORNER_MOSAIC_SIZE,
  };
}

function expectNear(actual: Quad, expected: Quad) {
  actual.forEach((p, i) => {
    expect(p.x).toBeCloseTo(expected[i]!.x, 6);
    expect(p.y).toBeCloseTo(expected[i]!.y, 6);
  });
}

describe("cornerWindows", () => {
  it("OCR の角を中心に、写真の長い辺の 24% の正方形を切り出す範囲にする", () => {
    const [topLeft] = cornerWindows(rough, image);
    expect(topLeft!.size).toBeCloseTo(1280 * 0.24, 6);
    expect(topLeft!.x + topLeft!.size / 2).toBeCloseTo(300, 6);
    expect(topLeft!.y + topLeft!.size / 2).toBeCloseTo(250, 6);
  });

  it("角が写真の端に近くても、切り出す範囲を写真の内側に収める", () => {
    const nearEdges: Quad = [
      { x: 10, y: 5 },
      { x: 1275, y: 8 },
      { x: 1270, y: 955 },
      { x: 3, y: 950 },
    ];
    for (const window of cornerWindows(nearEdges, image)) {
      expect(window.x).toBeGreaterThanOrEqual(0);
      expect(window.y).toBeGreaterThanOrEqual(0);
      expect(window.x + window.size).toBeLessThanOrEqual(image.width);
      expect(window.y + window.size).toBeLessThanOrEqual(image.height);
    }
  });
});

describe("refineCorners", () => {
  const windows = cornerWindows(rough, image);
  const answer = truth.map((p, i) => toMosaic(p, i, windows[i]!));

  it("拡大した区画の中で答えた角を、元の写真の座標に戻す", () => {
    expectNear(refineCorners(rough, windows, answer), truth);
  });

  it("見つからなかった角は OCR の位置のまま、ほかの角は合わせ込む", () => {
    const [tl, tr, br] = truth;
    expectNear(refineCorners(rough, windows, [answer[0]!, answer[1]!, answer[2]!, null]), [
      tl,
      tr,
      br,
      rough[3],
    ]);
  });

  it("区画の外や区切りの帯を指す角は使わず、OCR の位置のままにする", () => {
    const inGap = { x: 0.5, y: 0.2 };
    const inOtherTile = answer[2]!;
    const result = refineCorners(rough, windows, [inGap, inOtherTile, answer[2]!, answer[3]!]);
    expectNear(result, [rough[0], rough[1], truth[2], truth[3]]);
  });

  it("合わせ込んだ結果が凸四角形でなければ、OCR の四隅をそのまま使う", () => {
    const square: Quad = [
      { x: 450, y: 450 },
      { x: 550, y: 450 },
      { x: 550, y: 550 },
      { x: 450, y: 550 },
    ];
    const tight = cornerWindows(square, image);
    const dented = [{ x: 530, y: 530 }, ...square.slice(1)].map((p, i) =>
      toMosaic(p, i, tight[i]!),
    );
    expect(refineCorners(square, tight, dented)).toEqual(square);
  });

  it("面積が大きく変わる答えは使わず、OCR の四隅をそのまま使う", () => {
    const shrunk = rough.map((p, i) => {
      const w = windows[i]!;
      const towardCenter = { x: i === 0 || i === 3 ? 0.98 : 0.02, y: i < 2 ? 0.98 : 0.02 };
      return { x: w.x + towardCenter.x * w.size, y: w.y + towardCenter.y * w.size };
    });
    const result = refineCorners(
      rough,
      windows,
      shrunk.map((p, i) => toMosaic(p, i, windows[i]!)),
    );
    expect(result).toEqual(rough);
  });
});

describe("fitCorners", () => {
  it("切り出す範囲を渡してモデルに角を尋ね、答えで四隅を合わせ込む", async () => {
    const ask = vi.fn(async (windows: CornerWindow[]) =>
      truth.map((p, i) => toMosaic(p, i, windows[i]!)),
    );
    expectNear(await fitCorners(rough, image, ask), truth);
    expect(ask).toHaveBeenCalledWith(cornerWindows(rough, image));
  });

  it("モデルへの問い合わせが失敗したら、OCR の四隅をそのまま使う", async () => {
    const ask = vi.fn(async () => {
      throw new Error("busy");
    });
    expect(await fitCorners(rough, image, ask)).toEqual(rough);
  });
});

describe("parseCardCornerResponse", () => {
  const corner = (x: number, y: number) => ({ found: true, x, y });

  it("0〜1000 の座標を、並べた画像全体に対する割合にして、左上から時計回りに返す", () => {
    const response = {
      top_left: corner(100, 200),
      top_right: corner(900, 150),
      bottom_right: corner(950, 800),
      bottom_left: corner(80, 850),
    };
    expect(parseCardCornerResponse(response)).toEqual([
      { x: 0.1, y: 0.2 },
      { x: 0.9, y: 0.15 },
      { x: 0.95, y: 0.8 },
      { x: 0.08, y: 0.85 },
    ]);
  });

  it("前後に文があっても JSON を取り出し、見つからなかった角や壊れた角は null にする", () => {
    const response = `\`\`\`json\n${JSON.stringify({
      top_left: corner(100, 200),
      top_right: { found: false, x: 0, y: 0 },
      bottom_right: { found: true, x: "950" },
      bottom_left: corner(80, 850),
    })}\n\`\`\``;
    expect(parseCardCornerResponse(response)).toEqual([
      { x: 0.1, y: 0.2 },
      null,
      null,
      { x: 0.08, y: 0.85 },
    ]);
  });

  it("角が一つも見つからない応答や JSON でない応答は、読み取れなかったものとする", () => {
    const none = { found: false, x: 0, y: 0 };
    expect(
      parseCardCornerResponse({
        top_left: none,
        top_right: none,
        bottom_right: none,
        bottom_left: none,
      }),
    ).toBeNull();
    expect(parseCardCornerResponse("わかりません")).toBeNull();
    expect(parseCardCornerResponse("{壊れた JSON}")).toBeNull();
    expect(parseCardCornerCompletion({ choices: [] })).toBeNull();
  });
});

describe("cardCornerRequest", () => {
  it("並べた画像を渡し、四つの角すべてを答える形式を指定する", () => {
    const request = cardCornerRequest("data:image/jpeg;base64,/9j/AA==");
    const [text, picture] = request.messages[0]!.content;
    expect(text).toMatchObject({ type: "text" });
    expect(picture).toEqual({
      type: "image_url",
      image_url: { url: "data:image/jpeg;base64,/9j/AA==" },
    });
    expect(request.response_format.json_schema.schema.required).toEqual([
      "top_left",
      "top_right",
      "bottom_right",
      "bottom_left",
    ]);
  });
});
