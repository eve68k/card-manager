import { useState } from "react";
import type { Quad } from "../card-crop";
import { CARD_IMAGE_DELETION } from "../card-image";
import type { PreparedCard } from "../card-ocr-client";
import { usePendingTask } from "#shared/forms/pending.ts";
import { AttachedCardImage, type AttachedPhoto } from "../AttachedCardImage/AttachedCardImage";
import type { CropPhoto } from "../CardCropEditor/CardCropEditor";
import { Spinner } from "#shared/ui/PendingButton/PendingButton.tsx";
import "./CardImageField.css";

export const CARD_IMAGE_FIELD_MESSAGES = {
  empty: "名刺の画像はまだありません。",
  deletion: "「保存する」を押すと、名刺の画像を削除します。",
  unreadable: "写真を処理できませんでした。別の写真で、もう一度お試しください。",
} as const;

export function CardImageField<P extends CropPhoto>({
  src,
  alt,
  image,
  attached,
  error,
  prepare,
  locate,
  recrop,
  detach,
  requestDeletion,
}: {
  src: string | null;
  alt: string;
  image: string;
  attached: AttachedPhoto<P> | null;
  error: string | undefined;
  prepare: (file: File) => Promise<PreparedCard>;
  locate: (image: string) => Promise<Quad | null>;
  recrop: (quad: Quad) => void;
  detach: () => void;
  requestDeletion: () => void;
}) {
  const loading = usePendingTask<"load">();
  const [unreadable, setUnreadable] = useState(false);
  const pending = loading.isPending("load");
  const deleting = image === CARD_IMAGE_DELETION;

  const choose = (file: File) =>
    loading.run("load", async () => {
      setUnreadable(false);
      let prepared: PreparedCard;
      try {
        prepared = await prepare(file);
      } catch {
        setUnreadable(true);
        return;
      }
      locate(prepared.image)
        .then(prepared.located)
        .catch(() => prepared.located(null));
    });

  return (
    <fieldset className="field">
      <legend>名刺の画像</legend>
      {image && !deleting ? (
        <AttachedCardImage
          key={attached?.photo.url}
          image={image}
          attached={attached}
          error={error}
          submitVerb="保存"
          detachLabel={src ? "元の画像に戻す" : "画像を外す"}
          recrop={recrop}
          detach={detach}
        />
      ) : deleting ? (
        <p className="hint" role="status">
          {CARD_IMAGE_FIELD_MESSAGES.deletion}
        </p>
      ) : src ? (
        <img className="card-image-photo" src={src} alt={alt} />
      ) : (
        <p className="hint">{CARD_IMAGE_FIELD_MESSAGES.empty}</p>
      )}
      <div className="card-image-actions">
        <label className="button small" aria-busy={pending || undefined}>
          {pending && <Spinner />}
          {src || image ? "撮り直す" : "名刺を撮る"}
          <input
            type="file"
            accept="image/*"
            capture="environment"
            className="visually-hidden"
            disabled={pending}
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) void choose(file);
            }}
          />
        </label>
        {deleting && (
          <button type="button" className="button small" onClick={detach}>
            削除をやめる
          </button>
        )}
        {src && !image && (
          <button
            type="button"
            className="button small danger-outline"
            disabled={pending}
            onClick={requestDeletion}
          >
            画像を削除
          </button>
        )}
      </div>
      {unreadable && (
        <p className="field-error" role="alert">
          {CARD_IMAGE_FIELD_MESSAGES.unreadable}
        </p>
      )}
    </fieldset>
  );
}
