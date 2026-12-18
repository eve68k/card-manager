import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { act, click, render } from "#shared/testing/dom.ts";
import type { CardFields } from "../src/card-ocr";
import {
  CARD_OCR_FAILURE_MESSAGES,
  CardOcrFailure,
  type CardOcrFailureKind,
} from "../src/card-ocr-failure";
import { CardOcrPanel, type ReadCard } from "../src/components/CardOcrPanel";

function Harness({ initial, readCard }: { initial: CardFields; readCard: ReadCard }) {
  const [data, setData] = useState(initial);
  return (
    <>
      <CardOcrPanel
        current={data}
        setField={(key, value) => setData((d) => ({ ...d, [key]: value }))}
        readCard={readCard}
      />
      <output id="name">{data.name}</output>
      <output id="affiliation">{data.affiliation}</output>
      <button type="button" onClick={() => setData((d) => ({ ...d, name: "手入力" }))}>
        名前を入力
      </button>
    </>
  );
}

function pendingRead() {
  let resolve!: (fields: CardFields) => void;
  let reject!: (error: unknown) => void;
  const readCard = vi.fn<ReadCard>(
    () =>
      new Promise<CardFields>((res, rej) => {
        resolve = res;
        reject = rej;
      }),
  );
  return { readCard, resolve: (f: CardFields) => resolve(f), reject: (e: unknown) => reject(e) };
}

async function choosePhoto(container: HTMLElement) {
  const input = container.querySelector<HTMLInputElement>('input[type="file"]')!;
  const file = new File(["x"], "card.jpg", { type: "image/jpeg" });
  Object.defineProperty(input, "files", { value: [file], configurable: true });
  await act(async () => input.dispatchEvent(new Event("change", { bubbles: true })));
}

function text(container: HTMLElement, selector: string) {
  return container.querySelector(selector)?.textContent ?? "";
}

const mounted: { unmount: () => unknown }[] = [];
afterEach(async () => {
  for (const view of mounted.splice(0)) await view.unmount();
});

async function mount(initial: CardFields, readCard: ReadCard) {
  const view = await render(<Harness initial={initial} readCard={readCard} />);
  mounted.push(view);
  return view;
}

describe("CardOcrPanel", () => {
  it("読み取り中も入力を続けられ、結果が届いたら空の欄だけを埋める", async () => {
    const read = pendingRead();
    const { container, button } = await mount({ name: "", affiliation: "" }, read.readCard);

    await choosePhoto(container);
    expect(text(container, '[role="status"]')).toContain("読み取っています");

    await click(button("名前を入力"));
    await act(async () => read.resolve({ name: "山田 太郎", affiliation: "株式会社サンプル" }));

    expect(text(container, "#name")).toBe("手入力");
    expect(text(container, "#affiliation")).toBe("株式会社サンプル");
  });

  it("入力済みの欄は候補として示し、置き換えるを押したときだけ反映する", async () => {
    const read = pendingRead();
    const { container, button } = await mount({ name: "やまだ", affiliation: "" }, read.readCard);

    await choosePhoto(container);
    await act(async () => read.resolve({ name: "山田 太郎", affiliation: "" }));

    expect(text(container, "#name")).toBe("やまだ");
    expect(text(container, ".card-ocr-suggestion")).toContain("山田 太郎");

    await click(button("置き換える"));
    expect(text(container, "#name")).toBe("山田 太郎");
    expect(container.querySelector(".card-ocr-suggestion")).toBeNull();
  });

  it("読み取りに失敗しても入力内容はそのままで、失敗を知らせるだけにする", async () => {
    const read = pendingRead();
    const { container } = await mount({ name: "やまだ", affiliation: "" }, read.readCard);

    await choosePhoto(container);
    await act(async () => read.reject(new CardOcrFailure("unreadable")));

    expect(text(container, "#name")).toBe("やまだ");
    expect(text(container, '[role="status"]')).toBe(CARD_OCR_FAILURE_MESSAGES.unreadable);
  });

  it.each(Object.keys(CARD_OCR_FAILURE_MESSAGES) as CardOcrFailureKind[])(
    "失敗の種類 %s では、利用者が次にすることが分かる文言を出す",
    async (kind) => {
      const read = pendingRead();
      const { container } = await mount({ name: "", affiliation: "" }, read.readCard);

      await choosePhoto(container);
      await act(async () => read.reject(new CardOcrFailure(kind)));

      expect(text(container, '[role="status"]')).toBe(CARD_OCR_FAILURE_MESSAGES[kind]);
    },
  );

  it("想定していない失敗は、読み取りサービスにつながらなかったものとして知らせる", async () => {
    const read = pendingRead();
    const { container } = await mount({ name: "", affiliation: "" }, read.readCard);

    await choosePhoto(container);
    await act(async () => read.reject(new TypeError("boom")));

    const status = text(container, '[role="status"]');
    expect(status).toBe(CARD_OCR_FAILURE_MESSAGES.service);
    expect(status).not.toContain("boom");
  });

  it("読み取り中に撮り直したら、前の写真の結果は使わない", async () => {
    const first = pendingRead();
    const second = pendingRead();
    const readCard = vi
      .fn<ReadCard>()
      .mockImplementationOnce(first.readCard)
      .mockImplementationOnce(second.readCard);
    const { container } = await mount({ name: "", affiliation: "" }, readCard);

    await choosePhoto(container);
    await choosePhoto(container);
    await act(async () => first.resolve({ name: "古い写真", affiliation: "" }));
    expect(text(container, "#name")).toBe("");

    await act(async () => second.resolve({ name: "新しい写真", affiliation: "" }));
    expect(text(container, "#name")).toBe("新しい写真");
  });
});
