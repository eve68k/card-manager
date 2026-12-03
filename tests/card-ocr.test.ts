import { describe, expect, it } from "vite-plus/test";
import {
  cardOcrRequest,
  cardOcrRequestSchema,
  mergeCardOcr,
  parseCardOcrCompletion,
  parseCardOcrResponse,
} from "../src/card-ocr";

describe("parseCardOcrResponse", () => {
  it("モデルの応答に前後の文やコードブロックがあっても、JSON から名前と所属を取り出す", () => {
    const response =
      '```json\n{"name": "山田  太郎", "affiliation": "株式会社サンプル 開発部"}\n```';
    expect(parseCardOcrResponse(response)).toEqual({
      name: "山田 太郎",
      affiliation: "株式会社サンプル 開発部",
    });
  });

  it("オブジェクトで返ってきた応答もそのまま受け付ける", () => {
    expect(parseCardOcrResponse({ name: "Hanako", affiliation: "" })).toEqual({
      name: "Hanako",
      affiliation: "",
    });
  });

  it("片方の項目が文字列でなければ、その項目だけ空として扱う", () => {
    expect(parseCardOcrResponse({ name: null, affiliation: "Example Inc." })).toEqual({
      name: "",
      affiliation: "Example Inc.",
    });
  });

  it("JSON がない応答や、両方とも空の応答は読み取れなかったものとする", () => {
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
    });
  });

  it("本文がない応答は読み取れなかったものとする", () => {
    expect(parseCardOcrCompletion({ choices: [{ message: { content: null } }] })).toBeNull();
    expect(parseCardOcrCompletion({ choices: [] })).toBeNull();
  });
});
