import type { Point, Size } from "../card-crop";
import {
  CARD_CORNER_SCALE,
  type CardCornerEstimates,
  type CardCornerName,
  type CardCornersRejection,
} from "../card-ocr";

export type CornerRange = {
  corner: CardCornerName;
  x: number;
  y: number;
  width: number;
  height: number;
};

export type CornerEstimateShapes = {
  used: boolean;
  outline: Point[] | null;
  medians: { corner: CardCornerName; point: Point }[];
  ranges: CornerRange[];
};

export function cornerEstimateShapes(
  estimates: CardCornerEstimates,
  { width, height }: Size,
): CornerEstimateShapes {
  const toX = (value: number) => (value / CARD_CORNER_SCALE) * width;
  const toY = (value: number) => (value / CARD_CORNER_SCALE) * height;
  const medians: CornerEstimateShapes["medians"] = [];
  const ranges: CornerRange[] = [];
  for (const { corner, x, y } of estimates.corners) {
    if (!x || !y) continue;
    medians.push({ corner, point: { x: toX(x.median), y: toY(y.median) } });
    ranges.push({
      corner,
      x: toX(x.p10),
      y: toY(y.p10),
      width: toX(x.p90) - toX(x.p10),
      height: toY(y.p90) - toY(y.p10),
    });
  }
  return {
    used: estimates.rejected === null,
    outline: medians.length === 4 ? medians.map(({ point }) => point) : null,
    medians,
    ranges,
  };
}

const REJECTION_REASONS: Record<CardCornersRejection, string> = {
  missing: "読み取れなかった角があるため",
  spread: "位置の幅が広すぎるため",
  outside: "写真の外を指しているため",
  not_convex: "四角形にならないため",
  too_small: "小さすぎるため",
};

export function cornerEstimateLegend(estimates: CardCornerEstimates | null): string {
  if (!estimates) return "AI が答えた四隅はありません。";
  if (estimates.rejected === null)
    return "緑の実線が AI の答えた四隅、角の四角が位置の幅 (10〜90%) です。この四隅で切り抜いています。";
  return `橙の点線が AI の答えた四隅、角の四角が位置の幅 (10〜90%) です。${REJECTION_REASONS[estimates.rejected]}使っていません。`;
}

export function CornerEstimateOverlay({
  estimates,
  size,
}: {
  estimates: CardCornerEstimates;
  size: Size;
}) {
  const { used, outline, medians, ranges } = cornerEstimateShapes(estimates, size);
  const dot = Math.max(size.width, size.height) * 0.006;
  return (
    <g
      className={`card-estimate ${used ? "card-estimate-used" : "card-estimate-rejected"}`}
      aria-hidden="true"
    >
      {ranges.map(({ corner, ...rect }) => (
        <rect key={corner} className="card-estimate-range" {...rect} />
      ))}
      {outline && (
        <polygon
          className="card-estimate-outline"
          points={outline.map((p) => `${p.x},${p.y}`).join(" ")}
        />
      )}
      {medians.map(({ corner, point }) => (
        <circle key={corner} className="card-estimate-median" cx={point.x} cy={point.y} r={dot} />
      ))}
    </g>
  );
}
