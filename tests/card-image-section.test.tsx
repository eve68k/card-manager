import type { ActionResult } from "@void/react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { act, click, render } from "./dom";
import { CARD_IMAGE_MESSAGES, CardImageSection } from "../src/components/CardImageSection";
import type { Quad } from "../src/card-crop";
import type { CardLocation } from "../src/card-ocr";
import { CARD_CROP_HINTS, type CropPhoto } from "../src/components/CardCropEditor";

const photo: CropPhoto = {
  url: "data:image/jpeg;base64,/9j/AA==",
  size: { width: 400, height: 300 },
};

const corners: Quad = [
  { x: 40, y: 30 },
  { x: 360, y: 60 },
  { x: 350, y: 270 },
  { x: 50, y: 240 },
];

const location: CardLocation = {
  corners: [
    { x: 0.1, y: 0.1 },
    { x: 0.9, y: 0.2 },
    { x: 0.875, y: 0.9 },
    { x: 0.125, y: 0.8 },
  ],
  estimates: null,
};

function pendingLocate() {
  let resolve!: (location: CardLocation) => void;
  const locate = vi.fn(() => new Promise<CardLocation>((res) => (resolve = res)));
  return { locate, resolve: (next: CardLocation) => act(async () => resolve(next)) };
}

function framePoints(container: HTMLElement) {
  return container.querySelector(".card-crop-frame")?.getAttribute("points");
}

const image = "data:image/jpeg;base64,/9j/AA==";

const mounted: { unmount: () => unknown }[] = [];
afterEach(async () => {
  for (const view of mounted.splice(0)) await view.unmount();
});

async function mount(props: Partial<Parameters<typeof CardImageSection>[0]> = {}) {
  const view = await render(
    <CardImageSection
      src={null}
      alt="山田 花子 の名刺"
      load={async () => photo}
      locate={async () => location}
      crop={() => image}
      save={async () => ({ ok: true, pageData: undefined })}
      remove={async () => ({ ok: true, pageData: undefined })}
      {...props}
    />,
  );
  mounted.push(view);
  return view;
}

async function choosePhoto(container: HTMLElement) {
  const input = container.querySelector<HTMLInputElement>('input[type="file"]')!;
  const file = new File(["x"], "card.jpg", { type: "image/jpeg" });
  Object.defineProperty(input, "files", { value: [file], configurable: true });
  await act(async () => input.dispatchEvent(new Event("change", { bubbles: true })));
}

function failed(message: string): ActionResult {
  return { ok: false, error: Object.assign(new Error(message), { status: 400 }) as never };
}

describe("CardImageSection", () => {
  it("画像がなければ、まだ無いことと登録するボタンを示す", async () => {
    const { container } = await mount();
    expect(container.textContent).toContain("名刺の画像はまだありません");
    expect(container.textContent).toContain("名刺を撮って登録");
    expect(container.querySelector("img")).toBeNull();
  });

  it("画像があれば表示し、撮り直しと削除ができる", async () => {
    const { container } = await mount({ src: "/card-images/a.jpg" });
    expect(container.querySelector("img")?.getAttribute("src")).toBe("/card-images/a.jpg");
    expect(container.textContent).toContain("撮り直す");
    expect(container.textContent).toContain("画像を削除");
  });

  it("撮った写真はすぐに保存せず、四隅を読み取るまで写真全体を枠にして待つ", async () => {
    const save = vi.fn(async () => ({ ok: true, pageData: undefined }) as ActionResult);
    const pending = pendingLocate();
    const { container } = await mount({ save, locate: pending.locate });
    await choosePhoto(container);
    expect(save).not.toHaveBeenCalled();
    expect(pending.locate).toHaveBeenCalledWith(photo);
    expect(container.textContent).toContain(CARD_CROP_HINTS.reading);
    expect(framePoints(container)).toBe("0,0 400,0 400,300 0,300");

    await pending.resolve(location);
    expect(container.textContent).toContain(CARD_CROP_HINTS.located);
    expect(framePoints(container)).toBe("40,30 360,60 350,270 50,240");
  });

  it("読み取りを待つ間に枠を手で直していたら、届いた四隅で上書きしない", async () => {
    const pending = pendingLocate();
    const { container, button } = await mount({ locate: pending.locate });
    await choosePhoto(container);
    await click(button("写真全体"));
    await pending.resolve(location);
    expect(framePoints(container)).toBe("0,0 400,0 400,300 0,300");
    expect(container.textContent).toContain("自動の枠に戻す");
  });

  it("切り抜き枠を確かめてから、その枠で切り抜いた画像を保存する", async () => {
    const save = vi.fn(async () => ({ ok: true, pageData: undefined }) as ActionResult);
    const crop = vi.fn(() => image);
    const { container, button } = await mount({ save, crop });
    await choosePhoto(container);
    await click(button("切り抜いて保存"));
    expect(crop).toHaveBeenCalledWith(photo, corners);
    expect(save).toHaveBeenCalledWith(image);
    expect(container.querySelector("polygon")).toBeNull();
  });

  it("四隅を読み取れなければ、写真全体を枠にして手で合わせてもらう", async () => {
    const { container } = await mount({
      locate: async () => {
        throw new Error("unreadable");
      },
    });
    await choosePhoto(container);
    expect(container.textContent).toContain(CARD_CROP_HINTS.notFound);
    expect(framePoints(container)).toBe("0,0 400,0 400,300 0,300");
  });

  it("切り抜きをやめたら、何も保存せずに元の表示へ戻る", async () => {
    const save = vi.fn(async () => ({ ok: true, pageData: undefined }) as ActionResult);
    const { container, button } = await mount({ save });
    await choosePhoto(container);
    await click(button("やめる"));
    expect(save).not.toHaveBeenCalled();
    expect(container.textContent).toContain("名刺の画像はまだありません");
  });

  it("写真を読み込めなければ、保存せずに理由を示す", async () => {
    const save = vi.fn(async () => ({ ok: true, pageData: undefined }) as ActionResult);
    const { container } = await mount({
      save,
      load: async () => {
        throw new Error("decode");
      },
    });
    await choosePhoto(container);
    expect(save).not.toHaveBeenCalled();
    expect(container.querySelector('[role="alert"]')?.textContent).toBe(CARD_IMAGE_MESSAGES.image);
  });

  it("保存が断られたら、切り抜き枠を残したままサーバーが返した理由を示す", async () => {
    const { container, button } = await mount({
      save: async () => failed("名刺の画像を読み込めませんでした"),
    });
    await choosePhoto(container);
    await click(button("切り抜いて保存"));
    expect(container.querySelector("polygon")).not.toBeNull();
    expect(container.querySelector('[role="alert"]')?.textContent).toBe(
      `${CARD_IMAGE_MESSAGES.save}名刺の画像を読み込めませんでした`,
    );
  });

  it("通信できずに保存できなければ、やり直しを促す", async () => {
    const { container, button } = await mount({
      save: async () => {
        throw new TypeError("Failed to fetch");
      },
    });
    await choosePhoto(container);
    await click(button("切り抜いて保存"));
    expect(container.querySelector('[role="alert"]')?.textContent).toBe(
      `${CARD_IMAGE_MESSAGES.save}${CARD_IMAGE_MESSAGES.retry}`,
    );
  });

  it("削除は確認してから実行する", async () => {
    const remove = vi.fn(async () => ({ ok: true, pageData: undefined }) as ActionResult);
    const { button } = await mount({ src: "/card-images/a.jpg", remove });
    await click(button("画像を削除"));
    expect(remove).not.toHaveBeenCalled();
    await click(button("本当に削除する"));
    expect(remove).toHaveBeenCalled();
  });
});
