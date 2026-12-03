import { useState } from "react";
import type { Quad } from "../card-crop";
import { CardCropEditor, type CropPhoto } from "./CardCropEditor";

export type AttachedPhoto<P extends CropPhoto> = { photo: P; quad: Quad };

export const ATTACHED_CARD_IMAGE_HINTS = {
  cropped: "名刺の部分を切り抜いて、名刺の画像として一緒に登録します。",
  notDetected:
    "名刺の枠を見つけられなかったので、写真全体を登録します。「切り抜きを直す」で範囲を指定できます。",
  restored: "この画像を名刺の画像として一緒に登録します。",
} as const;

export function AttachedCardImage<P extends CropPhoto>({
  image,
  attached,
  error,
  recrop,
  detach,
}: {
  image: string;
  attached: AttachedPhoto<P> | null;
  error: string | undefined;
  recrop: (quad: Quad) => void;
  detach: () => void;
}) {
  const [editing, setEditing] = useState(false);
  if (!image) return null;

  if (editing && attached) {
    return (
      <CardCropEditor
        photo={attached.photo}
        initial={attached.quad}
        confirmLabel="この範囲で切り抜く"
        onConfirm={(quad) => {
          recrop(quad);
          setEditing(false);
        }}
        onCancel={() => setEditing(false)}
      />
    );
  }

  const hint = !attached
    ? ATTACHED_CARD_IMAGE_HINTS.restored
    : attached.photo.detected
      ? ATTACHED_CARD_IMAGE_HINTS.cropped
      : ATTACHED_CARD_IMAGE_HINTS.notDetected;

  return (
    <div className="attached-card-image">
      <img src={image} alt="登録する名刺" />
      <div className="attached-card-image-body">
        <p className="hint">{hint}</p>
        <div className="attached-card-image-actions">
          {attached && (
            <button type="button" className="button small" onClick={() => setEditing(true)}>
              切り抜きを直す
            </button>
          )}
          <button type="button" className="button small" onClick={detach}>
            画像を外す
          </button>
        </div>
        {error && (
          <p className="field-error" role="alert">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}
