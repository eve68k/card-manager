import type { R2UsageNotice } from "../r2-usage";
import "./R2UsageIndicator.css";

export function R2UsageIndicator({ notices }: { notices: R2UsageNotice[] }) {
  if (notices.length === 0) return null;
  const severity = notices.some((notice) => notice.severity === "danger") ? "danger" : "caution";
  return (
    <details className="usage-indicator" data-severity={severity}>
      <summary aria-label={`画像の保存容量のお知らせ (${notices.length}件)`}>
        <span className="usage-indicator-mark" aria-hidden="true">
          !
        </span>
      </summary>
      <ul className="usage-indicator-panel" role="status">
        {notices.map((notice) => (
          <li key={notice.text} data-severity={notice.severity}>
            {notice.text}
          </li>
        ))}
      </ul>
    </details>
  );
}
