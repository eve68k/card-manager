import { describe, expect, it } from "vite-plus/test";
import {
  cardOcrRequest,
  cardOcrRequestSchema,
  mergeCardOcr,
  parseCardOcrCompletion,
  parseCardCorners,
  parseCardOcrResponse,
} from "../src/card-ocr";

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
  it("モデルの応答に前後の文やコードブロックがあっても、JSON から名前と所属を取り出す", () => {
    const response =
      '```json\n{"name": "山田  太郎", "affiliation": "株式会社サンプル 開発部"}\n```';
    expect(parseCardOcrResponse(response)).toEqual({
      name: "山田 太郎",
      affiliation: "株式会社サンプル 開発部",
      corners: null,
    });
  });

  it("オブジェクトで返ってきた応答もそのまま受け付ける", () => {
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

  it("JSON がない応答や、名前も所属も四隅も無い応答は読み取れなかったものとする", () => {
    expect(parseCardOcrResponse("読み取れませんでした")).toBeNull();
    expect(parseCardOcrResponse('{"name": "", "affiliation": " "}')).toBeNull();
    expect(parseCardOcrResponse("{壊れた JSON}")).toBeNull();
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

describe("cardOcrRequest", () => {
  it("画像をプロンプトと一緒に送り、思考を止めて JSON だけを返させる", () => {
    const request = cardOcrRequest("data:image/jpeg;base64,/9j/AA==");
    expect(request.messages[0]?.content[1]).toEqual({
      type: "image_url",
      image_url: { url: "data:image/jpeg;base64,/9j/AA==" },
    });
    expect(request.response_format.type).toBe("json_schema");
    expect(request.chat_template_kwargs.enable_thinking).toBe(false);
  });

  it("名前と所属と同じ呼び出しで、名刺の四隅も返させる", () => {
    const { schema } = cardOcrRequest("data:image/jpeg;base64,/9j/AA==").response_format
      .json_schema;
    expect(schema.required).toContain("corners");
  });
});

describe("parseCardOcrCompletion", () => {
  it("Chat Completions 形式の応答の本文から名前と所属を取り出す", () => {
    const output = {
      choices: [
        { message: { content: '{"name": "山田 太郎", "affiliation": "株式会社サンプル"}' } },
      ],
    };
    expect(parseCardOcrCompletion(output)).toEqual({
      name: "山田 太郎",
      affiliation: "株式会社サンプル",
      corners: null,
    });
  });

  it("本文がない応答は読み取れなかったものとする", () => {
    expect(parseCardOcrCompletion({ choices: [{ message: { content: null } }] })).toBeNull();
    expect(parseCardOcrCompletion({ choices: [] })).toBeNull();
  });
});
