import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { click, render } from "./dom";
import type { Quad } from "../src/card-crop";
import {
  ATTACHED_CARD_IMAGE_HINTS,
  AttachedCardImage,
  type AttachedPhoto,
} from "../src/components/AttachedCardImage";
import type { CropPhoto } from "../src/components/CardCropEditor";

const detected: Quad = [
  { x: 40, y: 30 },
  { x: 360, y: 40 },
  { x: 350, y: 260 },
  { x: 50, y: 250 },
];
const photo: CropPhoto = { url: "data:,", size: { width: 400, height: 300 }, detected };
const image = "data:image/jpeg;base64,/9j/AA==";

const mounted: { unmount: () => unknown }[] = [];
afterEach(async () => {
  for (const view of mounted.splice(0)) await view.unmount();
});

async function mount(attached: AttachedPhoto<CropPhoto> | null, recrop = vi.fn()) {
  const view = await render(
    <AttachedCardImage
      image={image}
      attached={attached}
      error={undefined}
      recrop={recrop}
      detach={() => {}}
    />,
  );
  mounted.push(view);
  return view;
}

describe("AttachedCardImage", () => {
  it("自動で切り抜いた名刺を示し、入力を止めずに後から直せる", async () => {
    const { container } = await mount({ photo, quad: detected });
    expect(container.textContent).toContain(ATTACHED_CARD_IMAGE_HINTS.cropped);
    expect(container.textContent).toContain("切り抜きを直す");
    expect(container.querySelector("polygon")).toBeNull();
  });

  it("名刺の枠を見つけられなかったときは、写真全体を登録することと直し方を伝える", async () => {
    const { container } = await mount({ photo: { ...photo, detected: null }, quad: detected });
    expect(container.textContent).toContain(ATTACHED_CARD_IMAGE_HINTS.notDetected);
  });

  it("切り抜きを直すと、今の枠から調整し、決めた枠で切り抜き直す", async () => {
    const recrop = vi.fn();
    const { container, button } = await mount({ photo, quad: detected }, recrop);
    await click(button("切り抜きを直す"));
    expect(container.querySelector("polygon")?.getAttribute("points")).toBe(
      "40,30 360,40 350,260 50,250",
    );
    await click(button("写真全体"));
    await click(button("この範囲で切り抜く"));
    expect(recrop).toHaveBeenCalledWith([
      { x: 0, y: 0 },
      { x: 400, y: 0 },
      { x: 400, y: 300 },
      { x: 0, y: 300 },
    ]);
  });

  it("下書きから戻した画像は元の写真が無いので、切り抜きは直せない", async () => {
    const { container } = await mount(null);
    expect(container.textContent).toContain(ATTACHED_CARD_IMAGE_HINTS.restored);
    expect(container.textContent).not.toContain("切り抜きを直す");
  });
});
