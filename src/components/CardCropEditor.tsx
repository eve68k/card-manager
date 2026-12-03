import { useRef, useState, type PointerEvent } from "react";
import { clampPoint, fullQuad, type Point, type Quad, type Size } from "../card-crop";
import { PendingButton } from "./PendingButton";

const CORNER_LABELS = ["左上", "右上", "右下", "左下"] as const;

export const CARD_CROP_HINTS = {
  detected: "名刺の四隅に合わせました。ずれていたら丸を動かして直してください。",
  notDetected: "名刺の枠を見つけられませんでした。丸を名刺の四隅に動かしてください。",
} as const;

export type CropPhoto = { url: string; size: Size; detected: Quad | null };

export function CardCropEditor({
  photo: { url, size, detected },
  initial = detected ?? fullQuad(size),
  confirmLabel,
  pending = false,
  onConfirm,
  onCancel,
}: {
  photo: CropPhoto;
  initial?: Quad;
  confirmLabel: string;
  pending?: boolean;
  onConfirm: (quad: Quad) => void;
  onCancel: () => void;
}) {
  const [quad, setQuad] = useState<Quad>(initial);
  const [dragging, setDragging] = useState<number | null>(null);
  const svg = useRef<SVGSVGElement>(null);
  const handle = Math.max(size.width, size.height) * 0.03;

  const pointFrom = (event: PointerEvent): Point => {
    const rect = svg.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return quad[dragging ?? 0];
    return clampPoint(
      {
        x: ((event.clientX - rect.left) / rect.width) * size.width,
        y: ((event.clientY - rect.top) / rect.height) * size.height,
      },
      size,
    );
  };

  const move = (index: number, point: Point) =>
    setQuad((current) => current.map((p, i) => (i === index ? point : p)) as unknown as Quad);

  return (
    <div className="card-crop">
      <p className="hint">{detected ? CARD_CROP_HINTS.detected : CARD_CROP_HINTS.notDetected}</p>
      <div className="card-crop-stage">
        <img src={url} alt="撮った写真" draggable={false} />
        <svg
          ref={svg}
          viewBox={`0 0 ${size.width} ${size.height}`}
          preserveAspectRatio="none"
          onPointerMove={(event) => {
            if (dragging !== null) move(dragging, pointFrom(event));
          }}
          onPointerUp={() => setDragging(null)}
          onPointerCancel={() => setDragging(null)}
        >
          <path
            className="card-crop-shade"
            fillRule="evenodd"
            d={`M0 0H${size.width}V${size.height}H0Z M${quad.map((p) => `${p.x} ${p.y}`).join(" L")}Z`}
          />
          <polygon
            className="card-crop-frame"
            points={quad.map((p) => `${p.x},${p.y}`).join(" ")}
            strokeWidth={handle / 4}
          />
          {quad.map((point, index) => (
            <g key={CORNER_LABELS[index]}>
              <circle className="card-crop-handle" cx={point.x} cy={point.y} r={handle} />
              <circle
                className="card-crop-hit"
                cx={point.x}
                cy={point.y}
                r={handle * 2.5}
                role="slider"
                aria-label={`${CORNER_LABELS[index]}の角`}
                aria-valuetext={`${Math.round(point.x)}, ${Math.round(point.y)}`}
                onPointerDown={(event) => {
                  event.currentTarget.setPointerCapture?.(event.pointerId);
                  setDragging(index);
                }}
              />
            </g>
          ))}
        </svg>
      </div>
      <div className="card-crop-actions">
        <button type="button" className="button small" onClick={() => setQuad(fullQuad(size))}>
          写真全体
        </button>
        {detected && (
          <button type="button" className="button small" onClick={() => setQuad(detected)}>
            自動の枠に戻す
          </button>
        )}
      </div>
      <div className="card-crop-actions">
        <button type="button" className="button" onClick={onCancel} disabled={pending}>
          やめる
        </button>
        <PendingButton
          type="button"
          className="button primary"
          pending={pending}
          onClick={() => onConfirm(quad)}
        >
          {confirmLabel}
        </PendingButton>
      </div>
    </div>
  );
}
