import { describe, expect, it } from "vite-plus/test";
import {
  MAX_CORNER_SPREAD,
  cardOcrRequest,
  cardOcrRequestSchema,
  mergeCardOcr,
  parseCardCorners,
  readCardOcrOutput,
  parseCardOcrResponse,
} from "../src/card-ocr";
import { clairicImageFromDataUrl, type ClairicAnswer, type ClairicOutput } from "../src/clairic";

const corners = [
  { x: 100, y: 200 },
  { x: 900, y: 150 },
  { x: 950, y: 800 },
  { x: 80, y: 850 },
];
const normalized = [
  { x: 0.1, y: 0.2 },
  { x: 0.9, y: 0.15 },
  { x: 0.95, y: 0.8 },
  { x: 0.08, y: 0.85 },
];

describe("parseCardCorners", () => {
  it("0〜1000 の座標を、画像の大きさに対する割合にする", () => {
    expect(parseCardCorners(corners)).toEqual(normalized);
  });

  it("モデルが別の順で返しても、左上から時計回りに並べ直す", () => {
    const [tl, tr, br, bl] = corners;
    expect(parseCardCorners([br, bl, tl, tr])).toEqual(normalized);
  });

  it("画像の外を指す座標があれば、枠として使わない", () => {
    expect(parseCardCorners([...corners.slice(0, 3), { x: -10, y: 850 }])).toBeNull();
    expect(parseCardCorners([...corners.slice(0, 3), { x: 80, y: 1200 }])).toBeNull();
  });

  it("四つでない、数でない、空の応答は枠として使わない", () => {
    expect(parseCardCorners(corners.slice(0, 3))).toBeNull();
    expect(parseCardCorners([])).toBeNull();
    expect(parseCardCorners([...corners.slice(0, 3), { x: "80", y: 850 }])).toBeNull();
    expect(parseCardCorners(undefined)).toBeNull();
  });

  it("一直線に並んだ角や、小さすぎる枠は名刺の枠として使わない", () => {
    expect(
      parseCardCorners([
        { x: 100, y: 100 },
        { x: 500, y: 100 },
        { x: 900, y: 100 },
        { x: 500, y: 101 },
      ]),
    ).toBeNull();
    expect(
      parseCardCorners([
        { x: 500, y: 500 },
        { x: 550, y: 500 },
        { x: 550, y: 530 },
        { x: 500, y: 530 },
      ]),
    ).toBeNull();
  });
});

describe("parseCardOcrResponse", () => {
  it("サーバーが返した名前と所属を受け付ける", () => {
    expect(parseCardOcrResponse({ name: "Hanako", affiliation: "" })).toEqual({
      name: "Hanako",
      affiliation: "",
      corners: null,
      estimates: null,
    });
  });

  it("片方の項目が文字列でなければ、その項目だけ空として扱う", () => {
    expect(parseCardOcrResponse({ name: null, affiliation: "Example Inc." })).toEqual({
      name: "",
      affiliation: "Example Inc.",
      corners: null,
      estimates: null,
    });
  });

  it("名前と所属が空でも、名刺の四隅が分かれば切り抜きに使う", () => {
    expect(parseCardOcrResponse({ name: "", affiliation: "", corners })).toEqual({
      name: "",
      affiliation: "",
      corners: normalized,
      estimates: null,
    });
  });

  it("おかしな四隅は捨て、名前と所属だけを使う", () => {
    expect(
      parseCardOcrResponse({ name: "Hanako", affiliation: "", corners: [{ x: 1, y: 2 }] }),
    ).toEqual({ name: "Hanako", affiliation: "", corners: null, estimates: null });
  });

  it("オブジェクトでない応答や、名前も所属も四隅も無い応答は読み取れなかったものとする", () => {
    expect(parseCardOcrResponse("読み取れませんでした")).toBeNull();
    expect(parseCardOcrResponse({ name: "", affiliation: " " })).toBeNull();
    expect(parseCardOcrResponse(undefined)).toBeNull();
  });

  it("入力欄の上限より長い値は切り詰める", () => {
    const result = parseCardOcrResponse({ name: "あ".repeat(150), affiliation: "い".repeat(250) });
    expect(result?.name).toHaveLength(100);
    expect(result?.affiliation).toHaveLength(200);
  });
});

describe("mergeCardOcr", () => {
  const read = { name: "山田 太郎", affiliation: "株式会社サンプル" };

  it("空の欄には読み取った値を入れる", () => {
    expect(mergeCardOcr({ name: "", affiliation: " " }, read)).toEqual({
      fill: read,
      suggestions: {},
    });
  });

  it("入力済みの欄は上書きせず、異なる値を候補として返す", () => {
    expect(mergeCardOcr({ name: "やまだ", affiliation: "" }, read)).toEqual({
      fill: { affiliation: "株式会社サンプル" },
      suggestions: { name: "山田 太郎" },
    });
  });

  it("入力済みの値と同じものや、読み取れなかった項目は何もしない", () => {
    expect(
      mergeCardOcr({ name: "山田 太郎", affiliation: "" }, { ...read, affiliation: "" }),
    ).toEqual({ fill: {}, suggestions: {} });
  });
});

describe("cardOcrRequestSchema", () => {
  it("画像の data URL だけを受け付ける", () => {
    expect(
      cardOcrRequestSchema.safeParse({ image: "data:image/jpeg;base64,/9j/AA==" }).success,
    ).toBe(true);
    expect(cardOcrRequestSchema.safeParse({ image: "https://example.com/a.jpg" }).success).toBe(
      false,
    );
    expect(cardOcrRequestSchema.safeParse({ image: "data:text/html;base64,PGI+" }).success).toBe(
      false,
    );
  });
});

const image = "data:image/jpeg;base64,/9j/AA==";

describe("clairicImageFromDataUrl", () => {
  it("data URL を形式と base64 に分け、向きを自動で変えさせない", () => {
    expect(clairicImageFromDataUrl(image)).toEqual({
      content_type: "image/jpeg",
      base64: "/9j/AA==",
      rotation: 0,
    });
  });
});

describe("cardOcrRequest", () => {
  const request = cardOcrRequest(image);

  it("Clairic に画像を1枚だけ渡し、1回の呼び出しで名前・所属・四隅を尋ねる", () => {
    expect(request.model).toBe("@cf/cloudflare/clairic");
    expect(request.images).toEqual([clairicImageFromDataUrl(image)]);
    expect(Object.keys(request.fields)).toEqual([
      "name",
      "affiliation",
      "corner_top_left_x",
      "corner_top_left_y",
      "corner_top_right_x",
      "corner_top_right_y",
      "corner_bottom_right_x",
      "corner_bottom_right_y",
      "corner_bottom_left_x",
      "corner_bottom_left_y",
    ]);
  });

  it("名前と所属は入力欄の上限までの文字で尋ねる", () => {
    expect(request.fields.name).toMatchObject({ type: "text", maxLength: 100 });
    expect(request.fields.affiliation).toMatchObject({ type: "text", maxLength: 200 });
  });

  it("四隅は画像の左上を 0、右下を 1000 とした値の分布 (estimate) で尋ね、その座標系を指示に書く", () => {
    for (const [name, field] of Object.entries(request.fields)) {
      if (!name.startsWith("corner_")) continue;
      expect(field).toMatchObject({ type: "estimate", min: 0, max: 1000, step: 2 });
      expect(field.instructions).toContain("1000");
    }
  });
});

function text(value: string | null): ClairicAnswer {
  return { type: "text", value, valid: true, confidence: 0.9 };
}

function estimate(median: number, spread = 20): ClairicAnswer {
  return {
    type: "estimate",
    value: median,
    median,
    p10: median - spread / 2,
    p90: median + spread / 2,
  };
}

function output(answers: Record<string, ClairicAnswer>): ClairicOutput {
  return {
    model: "clairic-27b",
    answers,
    truncated: false,
    usage: { input_tokens: 4000, output_tokens: 40, passes: 3 },
  };
}

const cornerNames = ["top_left", "top_right", "bottom_right", "bottom_left"] as const;

function cornerAnswers(spread = 20): Record<string, ClairicAnswer> {
  return Object.fromEntries(
    cornerNames.flatMap((name, i) => [
      [`corner_${name}_x`, estimate(corners[i]!.x, spread)],
      [`corner_${name}_y`, estimate(corners[i]!.y, spread)],
    ]),
  );
}

describe("readCardOcrOutput", () => {
  it("項目ごとの答えから名前・所属と、中央値を画像に対する割合にした四隅を取り出す", () => {
    const { reading } = readCardOcrOutput(
      output({
        name: text("山田  太郎"),
        affiliation: text("株式会社サンプル 開発部"),
        ...cornerAnswers(),
      }),
    );
    expect(reading).toMatchObject({
      name: "山田 太郎",
      affiliation: "株式会社サンプル 開発部",
      corners: normalized,
    });
  });

  it("p10〜p90 の幅が閾値より広い角が1つでもあれば、四隅を使わず名前と所属だけを返す", () => {
    const { reading, log } = readCardOcrOutput(
      output({
        name: text("山田 太郎"),
        ...cornerAnswers(),
        corner_bottom_left_y: estimate(850, MAX_CORNER_SPREAD + 2),
      }),
    );
    expect(reading).toMatchObject({ name: "山田 太郎", affiliation: "", corners: null });
    expect(log).toMatchObject({
      cornersUsed: false,
      cornersRejected: "spread",
      maxCornerSpread: MAX_CORNER_SPREAD + 2,
    });
  });

  it("幅がちょうど閾値の角は使う", () => {
    const { reading, log } = readCardOcrOutput(output(cornerAnswers(MAX_CORNER_SPREAD)));
    expect(reading?.corners).toEqual(normalized);
    expect(log).toMatchObject({ cornersUsed: true, cornersRejected: null });
  });

  it("中央値がなければ value を座標に使う", () => {
    const answers = cornerAnswers();
    answers.corner_top_left_x = { ...estimate(100), median: undefined };
    expect(readCardOcrOutput(output(answers)).reading?.corners).toEqual(normalized);
  });

  it("角の答えが欠けている・値や p10・p90 がないときは四隅を使わない", () => {
    const name = text("Hanako");
    for (const broken of [
      { type: "estimate", value: null },
      { ...estimate(850), p90: undefined },
      { type: "estimate", value: "850" },
    ]) {
      const { reading, log } = readCardOcrOutput(
        output({ name, ...cornerAnswers(), corner_bottom_left_y: broken }),
      );
      expect(reading?.corners).toBeNull();
      expect(log.cornersRejected).toBe("missing");
    }
    const { corner_top_left_x: _, ...missing } = cornerAnswers();
    expect(readCardOcrOutput(output({ name, ...missing })).log.cornersRejected).toBe("missing");
  });

  it("幅が狭くても、凸でない四角形や小さすぎる枠は使わず、理由をログに残す", () => {
    const at = (points: [number, number][]) =>
      Object.fromEntries(
        cornerNames.flatMap((name, i) => [
          [`corner_${name}_x`, estimate(points[i]![0])],
          [`corner_${name}_y`, estimate(points[i]![1])],
        ]),
      );
    const small = at([
      [500, 500],
      [550, 500],
      [550, 530],
      [500, 530],
    ]);
    const line = at([
      [100, 100],
      [500, 100],
      [900, 100],
      [500, 101],
    ]);
    expect(readCardOcrOutput(output({ name: text("Hanako"), ...small }))).toMatchObject({
      reading: { name: "Hanako", affiliation: "", corners: null },
      log: { cornersRejected: "too_small" },
    });
    expect(readCardOcrOutput(output({ name: text("Hanako"), ...line })).log.cornersRejected).toBe(
      "not_convex",
    );
  });

  it("ログには使ったかどうかにかかわらず、各角の中央値と p10・p90 をモデル名とともに出す", () => {
    const answers = { ...cornerAnswers(), corner_top_left_x: estimate(100, 200) };
    const { log } = readCardOcrOutput(output({ name: text("Hanako"), ...answers }));
    expect(log).toMatchObject({
      model: "@cf/cloudflare/clairic",
      truncated: false,
      passes: 3,
      inputTokens: 4000,
      cornersUsed: false,
      cornersRejected: "spread",
      maxCornerSpread: 200,
    });
    expect(log.corners[0]).toEqual({
      corner: "top_left",
      x: { median: 100, p10: 0, p90: 200 },
      y: { median: 200, p10: 190, p90: 210 },
    });
    expect(log.corners.map(({ corner }) => corner)).toEqual(cornerNames);
  });

  it("画面に渡すため、使ったかどうかにかかわらず各角の推定と使わなかった理由を返す", () => {
    const answers = { ...cornerAnswers(), corner_top_left_x: estimate(100, 200) };
    const { reading } = readCardOcrOutput(output({ name: text("Hanako"), ...answers }));
    expect(reading?.corners).toBeNull();
    expect(reading?.estimates?.rejected).toBe("spread");
    expect(reading?.estimates?.corners[0]).toEqual({
      corner: "top_left",
      x: { median: 100, p10: 0, p90: 200 },
      y: { median: 200, p10: 190, p90: 210 },
    });
    expect(readCardOcrOutput(output(cornerAnswers())).reading?.estimates?.rejected).toBeNull();
  });

  it("どの角の推定もなければ、推定は null にする", () => {
    expect(readCardOcrOutput(output({ name: text("Hanako") })).reading?.estimates).toBeNull();
  });

  it("サーバーの応答の推定を受け付け、形が違えば推定だけを捨てる", () => {
    const estimates = readCardOcrOutput(output(cornerAnswers())).reading?.estimates;
    expect(parseCardOcrResponse({ name: "Hanako", estimates }, 1)?.estimates).toEqual(estimates);
    expect(parseCardOcrResponse({ name: "Hanako", estimates: { corners: "x" } }, 1)).toEqual({
      name: "Hanako",
      affiliation: "",
      corners: null,
      estimates: null,
    });
  });

  it("答えが無効だった項目は、理由をログに残す", () => {
    const { log } = readCardOcrOutput(
      output({
        name: { ...text(null), valid: false, failure_reason: "not_in_source" },
        ...cornerAnswers(),
      }),
    );
    expect(log.failures).toEqual(["name: not_in_source"]);
  });

  it("名前と所属が null でも、四隅が確かなら切り抜きに使う", () => {
    const { reading } = readCardOcrOutput(
      output({ name: text(null), affiliation: text(null), ...cornerAnswers() }),
    );
    expect(reading).toMatchObject({ name: "", affiliation: "", corners: normalized });
  });

  it("名前も所属も四隅も得られなければ読み取れなかったものとする", () => {
    expect(
      readCardOcrOutput(output({ name: text(null), ...cornerAnswers(500) })).reading,
    ).toBeNull();
    expect(readCardOcrOutput(output({})).reading).toBeNull();
  });
});
