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
  it("読み取れた名前と所属を返す", async () => {
    const send = respond(Response.json({ name: "山田 太郎", affiliation: "株式会社サンプル" }));
    await expect(requestCardOcr(image, send)).resolves.toEqual({
      name: "山田 太郎",
      affiliation: "株式会社サンプル",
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
  it("端末で写真を縮小できなければ、サーバーに送らず image の失敗にする", async () => {
    const send = vi.spyOn(globalThis, "fetch");
    const file = new File(["not an image"], "card.jpg", { type: "image/jpeg" });
    expect(await failureOf(readCardWithServer()(file))).toBe("image");
    expect(send).not.toHaveBeenCalled();
    send.mockRestore();
  });

  it("縮小した写真を名刺画像として渡してから、同じ写真で読み取りを頼む", async () => {
    const onImage = vi.fn<(image: string) => void>();
    const send = respond(Response.json({ name: "山田 太郎", affiliation: "" }));
    const file = new File(["x"], "card.jpg", { type: "image/jpeg" });

    const fields = await readCardWithServer(onImage, async () => image, send)(file);

    expect(onImage).toHaveBeenCalledWith(image);
    expect(JSON.parse(String(send.mock.calls[0]?.[1]?.body))).toEqual({ image });
    expect(fields).toEqual({ name: "山田 太郎", affiliation: "" });
  });

  it("読み取りに失敗しても、名刺画像は渡されている", async () => {
    const onImage = vi.fn<(image: string) => void>();
    const send = respond(new Response(null, { status: 422 }));
    const file = new File(["x"], "card.jpg", { type: "image/jpeg" });

    expect(await failureOf(readCardWithServer(onImage, async () => image, send)(file))).toBe(
      "unreadable",
    );
    expect(onImage).toHaveBeenCalledWith(image);
  });
});
