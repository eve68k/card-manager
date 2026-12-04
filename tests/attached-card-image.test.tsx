import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { act, click, render } from "./dom";
import { scaleQuad, type Quad } from "../src/card-crop";
import type { PreparedCard } from "../src/card-ocr-client";
import {
  ATTACHED_CARD_IMAGE_HINTS,
  AttachedCardImage,
  useAttachedCardPhoto,
} from "../src/components/AttachedCardImage";
import type { CropPhoto } from "../src/components/CardCropEditor";

const photo: CropPhoto = { url: "data:image/jpeg;base64,photo", size: { width: 400, height: 300 } };
const normalized: Quad = [
  { x: 0.1, y: 0.1 },
  { x: 0.9, y: 0.1 },
  { x: 0.9, y: 0.9 },
  { x: 0.1, y: 0.9 },
];
const file = new File(["x"], "card.jpg", { type: "image/jpeg" });

const mounted: { unmount: () => unknown }[] = [];
afterEach(async () => {
  for (const view of mounted.splice(0)) await view.unmount();
});

type Fit = (loaded: CropPhoto, corners: Quad) => Promise<Quad>;

const scaleToPhoto: Fit = async (loaded, corners) => scaleQuad(corners, loaded.size);

function Harness({
  onPrepare,
  fit,
}: {
  onPrepare: (prepare: (file: File) => Promise<PreparedCard>) => void;
  fit: Fit;
}) {
  const [image, setImage] = useState("");
  const { attached, prepare, recrop, detach } = useAttachedCardPhoto({
    load: async () => photo,
    fit,
    crop: (_photo, quad) => `cropped:${quad.map((p) => `${p.x},${p.y}`).join(" ")}`,
    setImage,
  });
  onPrepare(prepare);
  return (
    <>
      <output id="image">{image}</output>
      <AttachedCardImage
        image={image}
        attached={attached}
        error={undefined}
        recrop={recrop}
        detach={detach}
      />
    </>
  );
}

async function mount(fit: Fit = scaleToPhoto) {
  let prepare!: (file: File) => Promise<PreparedCard>;
  const view = await render(<Harness onPrepare={(p) => (prepare = p)} fit={fit} />);
  mounted.push(view);
  const prepared = await act(() => prepare(file));
  const image = () => view.container.querySelector("#image")?.textContent;
  return { ...view, prepared, image };
}

describe("新規登録で添付する名刺画像", () => {
  it("四隅を読み取るまでは写真全体を添付し、今登録すると写真全体になることを伝える", async () => {
    const { container, prepared, image } = await mount();
    expect(prepared.image).toBe(photo.url);
    expect(image()).toBe(photo.url);
    expect(container.textContent).toContain(ATTACHED_CARD_IMAGE_HINTS.reading);
  });

  it("四隅が届いたら、写真の大きさに直した四隅で切り抜いて差し替える", async () => {
    const { container, prepared, image } = await mount();
    await act(async () => prepared.located(normalized));
    expect(image()).toBe("cropped:40,30 360,30 360,270 40,270");
    expect(container.textContent).toContain(ATTACHED_CARD_IMAGE_HINTS.located);
  });

  it("四隅を合わせ込む間は読み取り中のまま待ち、合わせ込んだ四隅で切り抜く", async () => {
    let finish!: (quad: Quad) => void;
    const fit = vi.fn<Fit>(() => new Promise((resolve) => (finish = resolve)));
    const { container, prepared, image } = await mount(fit);
    let located!: Promise<void>;
    await act(async () => {
      located = prepared.located(normalized);
    });
    expect(fit).toHaveBeenCalledWith(photo, normalized);
    expect(image()).toBe(photo.url);
    expect(container.textContent).toContain(ATTACHED_CARD_IMAGE_HINTS.reading);
    await act(async () => {
      finish([
        { x: 42, y: 31 },
        { x: 358, y: 33 },
        { x: 361, y: 268 },
        { x: 39, y: 269 },
      ]);
      await located;
    });
    expect(image()).toBe("cropped:42,31 358,33 361,268 39,269");
    expect(container.textContent).toContain(ATTACHED_CARD_IMAGE_HINTS.located);
  });

  it("四隅を枠にする処理そのものが失敗したら、写真全体のまま直し方を伝える", async () => {
    const { container, prepared, image } = await mount(async () => {
      throw new Error("failed");
    });
    await act(async () => prepared.located(normalized));
    expect(image()).toBe(photo.url);
    expect(container.textContent).toContain(ATTACHED_CARD_IMAGE_HINTS.notFound);
  });

  it("四隅を読み取れなければ、写真全体のまま直し方を伝える", async () => {
    const { container, prepared, image } = await mount();
    await act(async () => prepared.located(null));
    expect(image()).toBe(photo.url);
    expect(container.textContent).toContain(ATTACHED_CARD_IMAGE_HINTS.notFound);
  });

  it("読み取りを待つ間に手で切り抜いていたら、届いた四隅で上書きしない", async () => {
    const { button, prepared, image } = await mount();
    await click(button("切り抜きを直す"));
    await click(button("この範囲で切り抜く"));
    expect(image()).toBe("cropped:0,0 400,0 400,300 0,300");
    await act(async () => prepared.located(normalized));
    expect(image()).toBe("cropped:0,0 400,0 400,300 0,300");
  });

  it("切り抜きを直す画面は、届いた四隅を枠にする", async () => {
    const { container, button, prepared } = await mount();
    await act(async () => prepared.located(normalized));
    await click(button("切り抜きを直す"));
    expect(container.querySelector("polygon")?.getAttribute("points")).toBe(
      "40,30 360,30 360,270 40,270",
    );
  });

  it("画像を外したあとに四隅が届いても、画像を付け直さない", async () => {
    const { button, prepared, image } = await mount();
    await click(button("画像を外す"));
    await act(async () => prepared.located(normalized));
    expect(image()).toBe("");
  });

  it("下書きから戻した画像は元の写真が無いので、切り抜きは直せない", async () => {
    const view = await render(
      <AttachedCardImage
        image={photo.url}
        attached={null}
        error={undefined}
        recrop={vi.fn()}
        detach={vi.fn()}
      />,
    );
    mounted.push(view);
    expect(view.container.textContent).toContain(ATTACHED_CARD_IMAGE_HINTS.restored);
    expect(view.container.textContent).not.toContain("切り抜きを直す");
  });
});
