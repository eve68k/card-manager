import { isVoidActionError, type ActionResult } from "@void/react";
import { useRef, useState } from "react";
import type { Quad } from "../card-crop";
import type { CardLocation } from "../card-ocr";
import { usePendingTask } from "../pending";
import { CardCropEditor, cardFrame, type CardFrame, type CropPhoto } from "./CardCropEditor";
import { ConfirmDeleteButton } from "./ConfirmDeleteButton";
import { Spinner } from "./PendingButton";

export const CARD_IMAGE_MESSAGES = {
  image: "写真を処理できませんでした。別の写真で、もう一度お試しください。",
  save: "名刺の画像を保存できませんでした。",
  delete: "名刺の画像を削除できませんでした。",
  session: "ログインの有効期限が切れました。ページを再読み込みしてから、もう一度お試しください。",
  retry: "通信状況を確かめて、もう一度お試しください。",
} as const;

async function failureMessage(
  prefix: string,
  request: () => Promise<ActionResult>,
): Promise<string | null> {
  try {
    const result = await request();
    return result.ok ? null : `${prefix}${result.error.message}`;
  } catch (error) {
    if (isVoidActionError(error) && (error.status === 401 || error.status === 403))
      return `${prefix}${CARD_IMAGE_MESSAGES.session}`;
    return `${prefix}${CARD_IMAGE_MESSAGES.retry}`;
  }
}

export function CardImageSection<P extends CropPhoto>({
  src,
  alt,
  load,
  locate,
  crop,
  save,
  remove,
}: {
  src: string | null;
  alt: string;
  load: (file: File) => Promise<P>;
  locate: (photo: P) => Promise<CardLocation>;
  crop: (photo: P, quad: Quad) => string;
  save: (image: string) => Promise<ActionResult>;
  remove: () => Promise<ActionResult>;
}) {
  const upload = usePendingTask<"load" | "save">();
  const [error, setError] = useState<string | null>(null);
  const [photo, setPhoto] = useState<P | null>(null);
  const [frame, setFrame] = useState<CardFrame>({ status: "reading" });
  const shown = useRef<P | null>(null);
  const show = (next: P | null) => {
    shown.current = next;
    setPhoto(next);
  };
  const uploading = upload.pendingKey !== null;

  const start = (file: File) =>
    upload.run("load", async () => {
      setError(null);
      let loaded: P;
      try {
        loaded = await load(file);
      } catch {
        setError(CARD_IMAGE_MESSAGES.image);
        return;
      }
      setFrame({ status: "reading" });
      show(loaded);
      locate(loaded).then(
        (location) => {
          if (shown.current === loaded) setFrame(cardFrame(location, loaded.size));
        },
        () => {
          if (shown.current === loaded) setFrame(cardFrame(null, loaded.size));
        },
      );
    });

  const confirm = (current: P, quad: Quad) =>
    upload.run("save", async () => {
      setError(null);
      let image: string;
      try {
        image = crop(current, quad);
      } catch {
        setError(CARD_IMAGE_MESSAGES.image);
        return;
      }
      const message = await failureMessage(CARD_IMAGE_MESSAGES.save, () => save(image));
      setError(message);
      if (message === null) show(null);
    });

  if (photo) {
    return (
      <section className="detail-section card-image">
        <h2>名刺</h2>
        <CardCropEditor
          key={photo.url}
          photo={photo}
          frame={frame}
          confirmLabel="切り抜いて保存"
          pending={upload.isPending("save")}
          onConfirm={(quad) => void confirm(photo, quad)}
          onCancel={() => show(null)}
        />
        {error && (
          <p className="field-error" role="alert">
            {error}
          </p>
        )}
      </section>
    );
  }

  return (
    <section className="detail-section card-image">
      <h2>名刺</h2>
      {src ? (
        <img className="card-image-photo" src={src} alt={alt} />
      ) : (
        <p className="card-image-empty">名刺の画像はまだありません。</p>
      )}
      <div className="card-image-actions">
        <label className="button" aria-busy={uploading || undefined}>
          {uploading && <Spinner />}
          {src ? "撮り直す" : "名刺を撮って登録"}
          <input
            type="file"
            accept="image/*"
            capture="environment"
            className="visually-hidden"
            disabled={uploading}
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) void start(file);
            }}
          />
        </label>
        {src && (
          <ConfirmDeleteButton
            label="画像を削除"
            onConfirm={async () => {
              setError(null);
              setError(await failureMessage(CARD_IMAGE_MESSAGES.delete, remove));
            }}
          />
        )}
      </div>
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
