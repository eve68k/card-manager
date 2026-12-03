import type { ActionResult } from "@void/react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { act, click, render } from "./dom";
import { CARD_IMAGE_MESSAGES, CardImageSection } from "../src/components/CardImageSection";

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
      shrink={async () => image}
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

  it("撮った写真を縮小してから保存する", async () => {
    const save = vi.fn(async () => ({ ok: true, pageData: undefined }) as ActionResult);
    const { container } = await mount({ save });
    await choosePhoto(container);
    expect(save).toHaveBeenCalledWith(image);
    expect(container.querySelector('[role="alert"]')).toBeNull();
  });

  it("写真を縮小できなければ、保存せずに理由を示す", async () => {
    const save = vi.fn(async () => ({ ok: true, pageData: undefined }) as ActionResult);
    const { container } = await mount({
      save,
      shrink: async () => {
        throw new Error("decode");
      },
    });
    await choosePhoto(container);
    expect(save).not.toHaveBeenCalled();
    expect(container.querySelector('[role="alert"]')?.textContent).toBe(CARD_IMAGE_MESSAGES.image);
  });

  it("保存が断られたら、サーバーが返した理由を示す", async () => {
    const { container } = await mount({
      save: async () => failed("名刺の画像を読み込めませんでした"),
    });
    await choosePhoto(container);
    expect(container.querySelector('[role="alert"]')?.textContent).toBe(
      `${CARD_IMAGE_MESSAGES.save}名刺の画像を読み込めませんでした`,
    );
  });

  it("通信できずに保存できなければ、やり直しを促す", async () => {
    const { container } = await mount({
      save: async () => {
        throw new TypeError("Failed to fetch");
      },
    });
    await choosePhoto(container);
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
