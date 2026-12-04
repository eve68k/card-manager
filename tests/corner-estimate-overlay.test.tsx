import { afterEach, describe, expect, it } from "vite-plus/test";
import { render } from "./dom";
import type { CardCornerEstimates } from "../src/card-ocr";
import { CardCropEditor, cardFrame, type CropPhoto } from "../src/components/CardCropEditor";
import {
  cornerEstimateLegend,
  cornerEstimateShapes,
} from "../src/components/CornerEstimateOverlay";

const size = { width: 400, height: 300 };
const photo: CropPhoto = { url: "data:image/jpeg;base64,photo", size };

function axis(median: number, p10: number, p90: number) {
  return { median, p10, p90 };
}

const estimates: CardCornerEstimates = {
  corners: [
    { corner: "top_left", x: axis(100, 90, 110), y: axis(100, 80, 120) },
    { corner: "top_right", x: axis(900, 890, 910), y: axis(100, 90, 110) },
    { corner: "bottom_right", x: axis(900, 890, 910), y: axis(900, 890, 910) },
    { corner: "bottom_left", x: axis(100, 0, 300), y: axis(900, 890, 910) },
  ],
  rejected: null,
};

const rejected: CardCornerEstimates = { ...estimates, rejected: "spread" };

const mounted: { unmount: () => unknown }[] = [];
afterEach(async () => {
  for (const view of mounted.splice(0)) await view.unmount();
});

describe("cornerEstimateShapes", () => {
  it("各角の中央値を写真の大きさに直し、四つそろえば結んだ四角形にする", () => {
    const shapes = cornerEstimateShapes(estimates, size);
    expect(shapes.outline).toEqual([
      { x: 40, y: 30 },
      { x: 360, y: 30 },
      { x: 360, y: 270 },
      { x: 40, y: 270 },
    ]);
    expect(shapes.used).toBe(true);
  });

  it("各角の p10〜p90 を、x と y の範囲でできる矩形にする", () => {
    const { ranges } = cornerEstimateShapes(estimates, size);
    expect(ranges[0]).toEqual({ corner: "top_left", x: 36, y: 24, width: 8, height: 12 });
    expect(ranges[3]).toEqual({ corner: "bottom_left", x: 0, y: 267, width: 120, height: 6 });
  });

  it("x か y の推定がない角は描かず、四隅がそろわなければ四角形を作らない", () => {
    const partial: CardCornerEstimates = {
      corners: estimates.corners.map((c, i) => (i === 2 ? { ...c, y: null } : c)),
      rejected: "missing",
    };
    const shapes = cornerEstimateShapes(partial, size);
    expect(shapes.outline).toBeNull();
    expect(shapes.ranges.map(({ corner }) => corner)).toEqual([
      "top_left",
      "top_right",
      "bottom_left",
    ]);
    expect(shapes.used).toBe(false);
  });
});

describe("cornerEstimateLegend", () => {
  it("使った四隅か、使わなかった理由を、線の見た目とともに説明する", () => {
    expect(cornerEstimateLegend(estimates)).toContain("緑の実線");
    expect(cornerEstimateLegend(rejected)).toContain("橙の点線");
    expect(cornerEstimateLegend(rejected)).toContain("位置の幅が広すぎるため使っていません");
    expect(cornerEstimateLegend(null)).toBe("AI が答えた四隅はありません。");
  });
});

async function mountEditor(frame: Parameters<typeof CardCropEditor>[0]["frame"]) {
  const view = await render(
    <CardCropEditor
      photo={photo}
      frame={frame}
      confirmLabel="この範囲で切り抜く"
      onConfirm={() => {}}
      onCancel={() => {}}
    />,
  );
  mounted.push(view);
  return view;
}

describe("切り抜きを直す画面の AI の四隅", () => {
  it("使った四隅は実線の印で、手で動かす枠の上、丸の下に描く", async () => {
    const { container } = await mountEditor(cardFrame({ corners: null, estimates }, size));
    const overlay = container.querySelector(".card-estimate");
    expect(overlay?.classList.contains("card-estimate-used")).toBe(true);
    expect(overlay?.querySelector("polygon")?.getAttribute("points")).toBe(
      "40,30 360,30 360,270 40,270",
    );
    expect(overlay?.querySelectorAll("rect")).toHaveLength(4);
    const frame = container.querySelector(".card-crop-frame")!;
    const handle = container.querySelector(".card-crop-handle")!;
    expect(frame.compareDocumentPosition(overlay!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(
      overlay!.compareDocumentPosition(handle) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(container.textContent).toContain(cornerEstimateLegend(estimates));
  });

  it("使わなかった四隅も、使わなかった印をつけて描く", async () => {
    const { container } = await mountEditor(
      cardFrame({ corners: null, estimates: rejected }, size),
    );
    expect(container.querySelector(".card-estimate-rejected")).not.toBeNull();
    expect(container.textContent).toContain(cornerEstimateLegend(rejected));
  });

  it("推定がなければ何も描かず、ないことを伝える", async () => {
    const { container } = await mountEditor(cardFrame(null, size));
    expect(container.querySelector(".card-estimate")).toBeNull();
    expect(container.textContent).toContain(cornerEstimateLegend(null));
  });

  it("読み取り中は描かず、説明も出さない", async () => {
    const { container } = await mountEditor({ status: "reading" });
    expect(container.querySelector(".card-estimate")).toBeNull();
    expect(container.querySelector(".card-estimate-legend")).toBeNull();
  });
});
