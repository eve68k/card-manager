import { isVoidActionError, type ActionResult } from "@void/react";
import { useState } from "react";
import { usePendingTask } from "../pending";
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

export function CardImageSection({
  src,
  alt,
  shrink,
  save,
  remove,
}: {
  src: string | null;
  alt: string;
  shrink: (file: File) => Promise<string>;
  save: (image: string) => Promise<ActionResult>;
  remove: () => Promise<ActionResult>;
}) {
  const upload = usePendingTask<"upload">();
  const [error, setError] = useState<string | null>(null);
  const uploading = upload.isPending("upload");

  const start = (file: File) =>
    upload.run("upload", async () => {
      setError(null);
      let image: string;
      try {
        image = await shrink(file);
      } catch {
        setError(CARD_IMAGE_MESSAGES.image);
        return;
      }
      setError(await failureMessage(CARD_IMAGE_MESSAGES.save, () => save(image)));
    });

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
