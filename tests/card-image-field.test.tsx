import { RouterContext } from "@void/react";
import type { ComponentProps, ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { act, click, render } from "#shared/testing/dom.ts";
import ContactPage from "../pages/contacts/[id]";
import EditContactPage from "../pages/contacts/[id]/edit";
import { CARD_IMAGE_DELETION } from "../src/card-image";
import type { CardReading } from "../src/card-ocr";
import { attachedCardImageHints } from "../src/components/AttachedCardImage";
import { CARD_IMAGE_FIELD_MESSAGES } from "../src/components/CardImageField";

const { loadCardPhoto, requestCardOcr } = vi.hoisted(() => ({
  loadCardPhoto: vi.fn(),
  requestCardOcr: vi.fn(),
}));
vi.mock("../src/card-photo", () => ({ loadCardPhoto, cropCardPhoto: () => "data:cropped" }));
vi.mock("../src/card-ocr-client", () => ({ requestCardOcr }));

type Router = ComponentProps<typeof RouterContext.Provider>["value"];

const savedImage = "/card-images/a.jpg";
const photo = { url: "data:whole", size: { width: 400, height: 300 } };
const corners = [
  { x: 0.1, y: 0.1 },
  { x: 0.9, y: 0.1 },
  { x: 0.9, y: 0.9 },
  { x: 0.1, y: 0.9 },
];
const hints = attachedCardImageHints("保存");
const contact = {
  name: "山田 花子",
  affiliation: "",
  memo: "",
  eventIds: [],
  socialLinks: [],
};

const visit = vi.fn();
const mounted: { unmount: () => unknown }[] = [];

beforeEach(() => {
  sessionStorage.clear();
  visit.mockReset().mockResolvedValue({});
  loadCardPhoto.mockReset().mockResolvedValue(photo);
  requestCardOcr.mockReset().mockResolvedValue({ name: "", affiliation: "", corners });
});

afterEach(async () => {
  for (const view of mounted.splice(0)) await view.unmount();
});

async function mount(page: ReactElement) {
  const router = { visit, prefetch: vi.fn(), url: new URL("http://localhost/") };
  const view = await render(
    <RouterContext.Provider value={router as unknown as Router}>{page}</RouterContext.Provider>,
  );
  mounted.push(view);
  const shownImage = () => view.container.querySelector("img")?.getAttribute("src");
  return { ...view, shownImage };
}

const mountEdit = (cardImageUrl: string | null) =>
  mount(
    <EditContactPage
      id={3}
      events={[]}
      cardImageUrl={cardImageUrl}
      initial={{ ...contact, tags: "" }}
    />,
  );

const mountDetail = (cardImageUrl: string | null) =>
  mount(
    <ContactPage
      contact={{
        ...contact,
        id: 3,
        tags: [],
        events: [],
        cardImageUrl,
        createdAt: "2026-12-01 00:00:00",
        updatedAt: "2026-12-01 00:00:00",
      }}
    />,
  );

async function choosePhoto(container: HTMLElement) {
  const input = container.querySelector<HTMLInputElement>('input[type="file"]')!;
  const file = new File(["x"], "card.jpg", { type: "image/jpeg" });
  Object.defineProperty(input, "files", { value: [file], configurable: true });
  await act(async () => input.dispatchEvent(new Event("change", { bubbles: true })));
}

function submittedCardImage() {
  expect(visit).toHaveBeenCalledTimes(1);
  return visit.mock.calls[0]?.[1].data.cardImage;
}

describe("人物詳細の名刺画像", () => {
  it.each([
    ["画像があれば表示するだけで", savedImage],
    ["画像がなければ無いことを示すだけで", null],
  ])("%s、画像を変える操作は置かない", async (_title, src) => {
    const { container, shownImage } = await mountDetail(src);
    expect(shownImage()).toBe(src ?? undefined);
    expect(container.textContent?.includes("名刺の画像はありません")).toBe(src === null);
    expect(container.querySelector('input[type="file"]')).toBeNull();
    expect([...container.querySelectorAll("button")].map((b) => b.textContent)).toEqual(["削除"]);
  });
});

describe("人物編集の名刺画像", () => {
  it("画像がなければ、まだ無いことと撮るボタンを示す", async () => {
    const { container } = await mountEdit(null);
    expect(container.textContent).toContain(CARD_IMAGE_FIELD_MESSAGES.empty);
    expect(container.textContent).toContain("名刺を撮る");
    expect(container.textContent).not.toContain("画像を削除");
  });

  it("画像に触らずに保存したら、登録済みの画像を変えない", async () => {
    const { button, shownImage } = await mountEdit(savedImage);
    expect(shownImage()).toBe(savedImage);
    await click(button("保存する"));
    expect(submittedCardImage()).toBe("");
  });

  it("撮り直した写真は名刺の部分を切り抜き、保存するまで送らない", async () => {
    const { container, button, shownImage } = await mountEdit(savedImage);
    await choosePhoto(container);
    expect(requestCardOcr).toHaveBeenCalledWith(photo.url);
    expect(shownImage()).toBe("data:cropped");
    expect(container.textContent).toContain(hints.located);
    expect(visit).not.toHaveBeenCalled();
    await click(button("保存する"));
    expect(submittedCardImage()).toBe("data:cropped");
  });

  it("四隅を読み取れなければ写真全体を使い、手で切り抜ける", async () => {
    requestCardOcr.mockRejectedValue(new Error("unreadable"));
    const { container, button, shownImage } = await mountEdit(null);
    await choosePhoto(container);
    expect(shownImage()).toBe(photo.url);
    expect(container.textContent).toContain(hints.notFound);
    await click(button("切り抜きを直す"));
    await click(button("この範囲で切り抜く"));
    expect(shownImage()).toBe("data:cropped");
  });

  it("撮り直しをやめたら、登録済みの画像に戻る", async () => {
    const { container, button, shownImage } = await mountEdit(savedImage);
    await choosePhoto(container);
    await click(button("元の画像に戻す"));
    expect(shownImage()).toBe(savedImage);
    await click(button("保存する"));
    expect(submittedCardImage()).toBe("");
  });

  it("画像の削除は、保存したときに送る", async () => {
    const { container, button, shownImage } = await mountEdit(savedImage);
    await click(button("画像を削除"));
    expect(shownImage()).toBeUndefined();
    expect(container.textContent).toContain(CARD_IMAGE_FIELD_MESSAGES.deletion);
    expect(visit).not.toHaveBeenCalled();
    await click(button("保存する"));
    expect(submittedCardImage()).toBe(CARD_IMAGE_DELETION);
  });

  it("画像の削除は、保存する前ならやめられる", async () => {
    const { button, shownImage } = await mountEdit(savedImage);
    await click(button("画像を削除"));
    await click(button("削除をやめる"));
    expect(shownImage()).toBe(savedImage);
  });

  it("写真を処理できなければ、登録済みの画像を残して理由を示す", async () => {
    loadCardPhoto.mockRejectedValue(new Error("decode"));
    const { container, shownImage } = await mountEdit(savedImage);
    await choosePhoto(container);
    expect(container.querySelector('[role="alert"]')?.textContent).toBe(
      CARD_IMAGE_FIELD_MESSAGES.unreadable,
    );
    expect(shownImage()).toBe(savedImage);
  });

  it("編集をキャンセルしたら、あとから四隅が届いても画像の変更を残さない", async () => {
    let finish!: (reading: CardReading) => void;
    requestCardOcr.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const { container, shownImage } = await mountEdit(savedImage);
    await choosePhoto(container);
    expect(shownImage()).toBe(photo.url);
    const cancel = [...container.querySelectorAll("a")].find((a) => a.textContent === "キャンセル");
    await click(cancel!);
    await act(async () => finish({ name: "", affiliation: "", corners } as never));
    expect(shownImage()).toBe(savedImage);
    expect(sessionStorage.length).toBe(0);
  });
});
