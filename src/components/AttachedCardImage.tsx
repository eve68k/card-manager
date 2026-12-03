export function AttachedCardImage({
  image,
  error,
  detach,
}: {
  image: string;
  error: string | undefined;
  detach: () => void;
}) {
  if (!image) return null;
  return (
    <div className="attached-card-image">
      <img src={image} alt="登録する名刺" />
      <div className="attached-card-image-body">
        <p className="hint">この写真を名刺の画像として一緒に登録します。</p>
        <button type="button" className="button small" onClick={detach}>
          画像を外す
        </button>
        {error && (
          <p className="field-error" role="alert">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}
