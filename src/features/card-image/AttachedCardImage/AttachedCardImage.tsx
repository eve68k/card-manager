import { useRef, useState } from "react";
import { scaleQuad, type Quad } from "../card-crop";
import type { PreparedCard } from "../card-ocr-client";
import { CardCropEditor, type CardFrame, type CropPhoto } from "../CardCropEditor/CardCropEditor";
import "./AttachedCardImage.css";

export type AttachedPhoto<P extends CropPhoto> = { photo: P; frame: CardFrame; quad: Quad | null };

export type SubmitVerb = "登録" | "保存";

export function attachedCardImageHints(verb: SubmitVerb) {
  return {
    reading: `名刺の四隅を読み取っています。読み取れたら名刺の部分を切り抜きます。今${verb}すると写真全体を${verb}します。`,
    located: `名刺の部分を切り抜いて、名刺の画像として一緒に${verb}します。`,
    notFound: `名刺の四隅を読み取れなかったので、写真全体を${verb}します。「切り抜きを直す」で範囲を指定できます。`,
    manual: `指定した範囲で切り抜いて、名刺の画像として一緒に${verb}します。`,
    restored: `この画像を名刺の画像として一緒に${verb}します。`,
  };
}

function hintOf(attached: AttachedPhoto<CropPhoto> | null, verb: SubmitVerb): string {
  const hints = attachedCardImageHints(verb);
  if (!attached) return hints.restored;
  if (attached.quad) return hints.manual;
  return hints[attached.frame.status];
}

export function AttachedCardImage<P extends CropPhoto>({
  image,
  attached,
  error,
  submitVerb,
  detachLabel,
  recrop,
  detach,
}: {
  image: string;
  attached: AttachedPhoto<P> | null;
  error: string | undefined;
  submitVerb: SubmitVerb;
  detachLabel: string;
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
      <img src={image} alt={`${submitVerb}する名刺`} />
      <div className="attached-card-image-body">
        <p className="hint" role="status">
          {hintOf(attached, submitVerb)}
        </p>
        <div className="attached-card-image-actions">
          {attached && (
            <button type="button" className="button small" onClick={() => setEditing(true)}>
              切り抜きを直す
            </button>
          )}
          <button type="button" className="button small" onClick={detach}>
            {detachLabel}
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
  crop,
  setImage,
}: {
  load: (file: File) => Promise<P>;
  crop: (photo: P, quad: Quad) => string;
  setImage: (image: string) => void;
}) {
  const [attached, setAttachedState] = useState<AttachedPhoto<P> | null>(null);
  const current = useRef<AttachedPhoto<P> | null>(null);
  const latest = useRef({ crop, setImage });
  latest.current = { crop, setImage };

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
      located: (corners) => {
        const now = current.current;
        if (now?.photo !== photo) return;
        const pixels = corners ? scaleQuad(corners, photo.size) : null;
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
