import { Spinner } from "./PendingButton";

export function PageLoading() {
  return (
    <div className="page-loading" role="status">
      <Spinner />
      <span>読み込み中…</span>
    </div>
  );
}
