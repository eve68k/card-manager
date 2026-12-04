import { useRef, useState } from "react";
import type { Quad } from "../card-crop";
import type { PreparedCard } from "../card-ocr-client";
import { CardCropEditor, type CardFrame, type CropPhoto } from "./CardCropEditor";

export type AttachedPhoto<P extends CropPhoto> = { photo: P; frame: CardFrame; quad: Quad | null };

export const ATTACHED_CARD_IMAGE_HINTS = {
  reading:
    "名刺の四隅を読み取っています。読み取れたら名刺の部分を切り抜きます。今登録すると写真全体を登録します。",
  located: "名刺の部分を切り抜いて、名刺の画像として一緒に登録します。",
  notFound:
    "名刺の四隅を読み取れなかったので、写真全体を登録します。「切り抜きを直す」で範囲を指定できます。",
  manual: "指定した範囲で切り抜いて、名刺の画像として一緒に登録します。",
  restored: "この画像を名刺の画像として一緒に登録します。",
} as const;

function hintOf(attached: AttachedPhoto<CropPhoto> | null): string {
  if (!attached) return ATTACHED_CARD_IMAGE_HINTS.restored;
  if (attached.quad) return ATTACHED_CARD_IMAGE_HINTS.manual;
  return ATTACHED_CARD_IMAGE_HINTS[attached.frame.status];
}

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
        frame={attached.frame}
        initial={attached.quad ?? undefined}
        confirmLabel="この範囲で切り抜く"
        onConfirm={(quad) => {
          recrop(quad);
          setEditing(false);
        }}
        onCancel={() => setEditing(false)}
      />
    );
  }

  return (
    <div className="attached-card-image">
      <img src={image} alt="登録する名刺" />
      <div className="attached-card-image-body">
        <p className="hint" role="status">
          {hintOf(attached)}
        </p>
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

export function useAttachedCardPhoto<P extends CropPhoto>({
  load,
  fit,
  crop,
  setImage,
}: {
  load: (file: File) => Promise<P>;
  fit: (photo: P, corners: Quad) => Promise<Quad>;
  crop: (photo: P, quad: Quad) => string;
  setImage: (image: string) => void;
}) {
  const [attached, setAttachedState] = useState<AttachedPhoto<P> | null>(null);
  const current = useRef<AttachedPhoto<P> | null>(null);
  const latest = useRef({ fit, crop, setImage });
  latest.current = { fit, crop, setImage };

  const setAttached = (next: AttachedPhoto<P> | null) => {
    current.current = next;
    setAttachedState(next);
  };

  const prepare = async (file: File): Promise<PreparedCard> => {
    const photo = await load(file);
    setAttached({ photo, frame: { status: "reading" }, quad: null });
    latest.current.setImage(photo.url);
    return {
      image: photo.url,
      located: async (corners) => {
        if (current.current?.photo !== photo) return;
        const pixels = corners && (await latest.current.fit(photo, corners).catch(() => null));
        const now = current.current;
        if (now?.photo !== photo) return;
        setAttached({
          ...now,
          frame: pixels ? { status: "located", corners: pixels } : { status: "notFound" },
        });
        if (pixels && !now.quad) latest.current.setImage(latest.current.crop(photo, pixels));
      },
    };
  };

  const recrop = (quad: Quad) => {
    const now = current.current;
    if (!now) return;
    setAttached({ ...now, quad });
    latest.current.setImage(latest.current.crop(now.photo, quad));
  };

  const detach = () => {
    setAttached(null);
    latest.current.setImage("");
  };

  return { attached, prepare, recrop, detach };
}
