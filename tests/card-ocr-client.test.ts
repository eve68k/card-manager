import "./dom";
import { describe, expect, it, vi } from "vite-plus/test";
import { readCardWithServer, requestCardOcr } from "../src/card-ocr-client";
import { CardOcrFailure, type CardOcrFailureKind } from "../src/card-ocr-failure";

const image = "data:image/jpeg;base64,/9j/AA==";

async function failureOf(promise: Promise<unknown>): Promise<CardOcrFailureKind> {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  if (!(error instanceof CardOcrFailure)) throw new Error(`not a CardOcrFailure: ${String(error)}`);
  return error.kind;
}

function respond(response: Response) {
  return vi.fn<typeof fetch>(async () => response);
}

describe("requestCardOcr", () => {
  it("読み取れた名前と所属を返し、四隅が無ければ null にする", async () => {
    const send = respond(Response.json({ name: "山田 太郎", affiliation: "株式会社サンプル" }));
    await expect(requestCardOcr(image, send)).resolves.toEqual({
      name: "山田 太郎",
      affiliation: "株式会社サンプル",
      corners: null,
      estimates: null,
    });
  });

  it.each([
    [422, "unreadable"],
    [429, "busy"],
    [401, "session"],
    [403, "session"],
    [400, "image"],
    [413, "image"],
    [500, "service"],
    [502, "service"],
  ] as const)("HTTP %i の応答は %s の失敗にする", async (status, kind) => {
    const send = respond(new Response("{}", { status }));
    expect(await failureOf(requestCardOcr(image, send))).toBe(kind);
  });

  it("通信できなければ network の失敗にする", async () => {
    const send = vi.fn<typeof fetch>(async () => {
      throw new TypeError("Failed to fetch");
    });
    expect(await failureOf(requestCardOcr(image, send))).toBe("network");
  });

  it("ログイン画面へ転送された応答は session の失敗にする", async () => {
    const response = new Response("<html></html>", { status: 200 });
    Object.defineProperty(response, "redirected", { value: true });
    expect(await failureOf(requestCardOcr(image, respond(response)))).toBe("session");
  });

  it("名前も所属もない応答は unreadable の失敗にする", async () => {
    const send = respond(Response.json({ name: "", affiliation: "" }));
    expect(await failureOf(requestCardOcr(image, send))).toBe("unreadable");
  });
});

describe("readCardWithServer", () => {
  const file = new File(["x"], "card.jpg", { type: "image/jpeg" });

  it("端末で写真を読み込めなければ、サーバーに送らず image の失敗にする", async () => {
    const send = vi.fn<typeof fetch>();
    const prepare = async () => {
      throw new Error("decode");
    };
    expect(await failureOf(readCardWithServer(prepare, send)(file))).toBe("image");
    expect(send).not.toHaveBeenCalled();
  });

  it("写真を送って、名前と所属を返し、四隅は写真の大きさに対する割合で渡す", async () => {
    const located = vi.fn();
    const corners = [
      { x: 0.1, y: 0.2 },
      { x: 0.9, y: 0.2 },
      { x: 0.9, y: 0.8 },
      { x: 0.1, y: 0.8 },
    ];
    const send = respond(Response.json({ name: "山田 太郎", affiliation: "", corners }));

    const fields = await readCardWithServer(async () => ({ image, located }), send)(file);

    expect(JSON.parse(String(send.mock.calls[0]?.[1]?.body))).toEqual({ image });
    expect(fields).toEqual({ name: "山田 太郎", affiliation: "" });
    expect(located).toHaveBeenCalledWith(expect.objectContaining({ corners, estimates: null }));
  });

  it("四隅を使わなかったときも、AI が答えた四隅の推定を渡す", async () => {
    const located = vi.fn();
    const estimates = {
      corners: [
        {
          corner: "top_left",
          x: { median: 100, p10: 0, p90: 200 },
          y: { median: 200, p10: 190, p90: 210 },
        },
      ],
      rejected: "spread",
    };
    const send = respond(Response.json({ name: "山田 太郎", affiliation: "", estimates }));
    await readCardWithServer(async () => ({ image, located }), send)(file);
    expect(located).toHaveBeenCalledWith(expect.objectContaining({ corners: null, estimates }));
  });

  it("読み取りに失敗したら、四隅は無いものとして知らせる", async () => {
    const located = vi.fn();
    const send = respond(new Response(null, { status: 502 }));
    expect(await failureOf(readCardWithServer(async () => ({ image, located }), send)(file))).toBe(
      "service",
    );
    expect(located).toHaveBeenCalledWith(null);
  });
});
