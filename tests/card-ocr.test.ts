import { describe, expect, it } from "vite-plus/test";
import {
  MIN_CORNER_CONFIDENCE,
  cardOcrRequest,
  cardOcrRequestSchema,
  mergeCardOcr,
  parseCardCorners,
  parseCardOcrAnswers,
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
    });
  });

  it("片方の項目が文字列でなければ、その項目だけ空として扱う", () => {
    expect(parseCardOcrResponse({ name: null, affiliation: "Example Inc." })).toEqual({
      name: "",
      affiliation: "Example Inc.",
      corners: null,
    });
  });

  it("名前と所属が空でも、名刺の四隅が分かれば切り抜きに使う", () => {
    expect(parseCardOcrResponse({ name: "", affiliation: "", corners })).toEqual({
      name: "",
      affiliation: "",
      corners: normalized,
    });
  });

  it("おかしな四隅は捨て、名前と所属だけを使う", () => {
    expect(
      parseCardOcrResponse({ name: "Hanako", affiliation: "", corners: [{ x: 1, y: 2 }] }),
    ).toEqual({ name: "Hanako", affiliation: "", corners: null });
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

  it("四隅は画像の左上を 0、右下を 1000 とした整数で尋ね、その座標系を指示に書く", () => {
    for (const [name, field] of Object.entries(request.fields)) {
      if (!name.startsWith("corner_")) continue;
      expect(field).toMatchObject({ type: "number", integer: true, minimum: 0, maximum: 1000 });
      expect(field.instructions).toContain("1000");
    }
  });
});

function answer(value: unknown, confidence = 0.9): ClairicAnswer {
  return { type: typeof value === "string" ? "text" : "number", value, valid: true, confidence };
}

function output(answers: Record<string, ClairicAnswer>): ClairicOutput {
  return {
    model: "clairic-27b",
    answers,
    truncated: false,
    usage: { input_tokens: 4000, output_tokens: 40, passes: 3 },
  };
}

function cornerAnswers(confidence = 0.9): Record<string, ClairicAnswer> {
  const [tl, tr, br, bl] = corners;
  return Object.fromEntries(
    (
      [
        ["top_left", tl],
        ["top_right", tr],
        ["bottom_right", br],
        ["bottom_left", bl],
      ] as const
    ).flatMap(([name, point]) => [
      [`corner_${name}_x`, answer(point!.x, confidence)],
      [`corner_${name}_y`, answer(point!.y, confidence)],
    ]),
  );
}

describe("parseCardOcrAnswers", () => {
  it("項目ごとの答えから名前・所属と、画像に対する割合の四隅を取り出す", () => {
    const result = parseCardOcrAnswers(
      output({
        name: answer("山田  太郎"),
        affiliation: answer("株式会社サンプル 開発部"),
        ...cornerAnswers(),
      }),
    );
    expect(result).toEqual({
      name: "山田 太郎",
      affiliation: "株式会社サンプル 開発部",
      corners: normalized,
    });
  });

  it("確信度が低い角が1つでもあれば、四隅を使わず名前と所属だけを返す", () => {
    const answers = {
      name: answer("山田 太郎"),
      affiliation: answer(""),
      ...cornerAnswers(),
      corner_bottom_left_y: answer(850, MIN_CORNER_CONFIDENCE / 2),
    };
    expect(parseCardOcrAnswers(output(answers))).toEqual({
      name: "山田 太郎",
      affiliation: "",
      corners: null,
    });
  });

  it("確信度がちょうど閾値の角は使う", () => {
    expect(parseCardOcrAnswers(output(cornerAnswers(MIN_CORNER_CONFIDENCE)))?.corners).toEqual(
      normalized,
    );
  });

  it("角の答えが null・数でない・無効・欠けているときは四隅を使わない", () => {
    const name = answer("Hanako");
    for (const broken of [
      answer(null),
      answer("850"),
      { ...answer(850), valid: false },
      { type: "number", value: 850 },
    ]) {
      const answers = { name, ...cornerAnswers(), corner_bottom_left_y: broken };
      expect(parseCardOcrAnswers(output(answers))?.corners).toBeNull();
    }
    const { corner_top_left_x: _, ...missing } = cornerAnswers();
    expect(parseCardOcrAnswers(output({ name, ...missing }))?.corners).toBeNull();
  });

  it("確信度が高くても、凸でない四角形や小さすぎる枠は使わない", () => {
    const small = {
      ...cornerAnswers(),
      corner_top_left_x: answer(500),
      corner_top_left_y: answer(500),
      corner_top_right_x: answer(550),
      corner_top_right_y: answer(500),
      corner_bottom_right_x: answer(550),
      corner_bottom_right_y: answer(530),
      corner_bottom_left_x: answer(500),
      corner_bottom_left_y: answer(530),
    };
    const line = {
      ...small,
      corner_top_right_x: answer(900),
      corner_bottom_right_x: answer(900),
      corner_bottom_right_y: answer(500),
      corner_bottom_left_y: answer(501),
    };
    for (const answers of [small, line]) {
      expect(parseCardOcrAnswers(output({ name: answer("Hanako"), ...answers }))).toEqual({
        name: "Hanako",
        affiliation: "",
        corners: null,
      });
    }
  });

  it("名前と所属が null でも、四隅が確かなら切り抜きに使う", () => {
    const result = parseCardOcrAnswers(
      output({ name: answer(null), affiliation: answer(null), ...cornerAnswers() }),
    );
    expect(result).toEqual({ name: "", affiliation: "", corners: normalized });
  });

  it("名前も所属も四隅も得られなければ読み取れなかったものとする", () => {
    expect(parseCardOcrAnswers(output({ name: answer(null), ...cornerAnswers(0.01) }))).toBeNull();
    expect(parseCardOcrAnswers(output({}))).toBeNull();
  });
});
