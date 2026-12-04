import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { act, click, render } from "./dom";
import type { Quad } from "../src/card-crop";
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

function Harness({
  onPrepare,
}: {
  onPrepare: (prepare: (file: File) => Promise<PreparedCard>) => void;
}) {
  const [image, setImage] = useState("");
  const { attached, prepare, recrop, detach } = useAttachedCardPhoto({
    load: async () => photo,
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

async function mount() {
  let prepare!: (file: File) => Promise<PreparedCard>;
  const view = await render(<Harness onPrepare={(p) => (prepare = p)} />);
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
    await act(async () => prepared.located({ corners: normalized, estimates: null }));
    expect(image()).toBe("cropped:40,30 360,30 360,270 40,270");
    expect(container.textContent).toContain(ATTACHED_CARD_IMAGE_HINTS.located);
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
    await act(async () => prepared.located({ corners: normalized, estimates: null }));
    expect(image()).toBe("cropped:0,0 400,0 400,300 0,300");
  });

  it("切り抜きを直す画面は、届いた四隅を枠にする", async () => {
    const { container, button, prepared } = await mount();
    await act(async () => prepared.located({ corners: normalized, estimates: null }));
    await click(button("切り抜きを直す"));
    expect(container.querySelector(".card-crop-frame")?.getAttribute("points")).toBe(
      "40,30 360,30 360,270 40,270",
    );
  });

  it("画像を外したあとに四隅が届いても、画像を付け直さない", async () => {
    const { button, prepared, image } = await mount();
    await click(button("画像を外す"));
    await act(async () => prepared.located({ corners: normalized, estimates: null }));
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
