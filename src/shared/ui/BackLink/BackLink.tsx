import "./BackLink.css";
import { Link } from "@void/react";
import type { RouteUrl } from "void/routes";
import { cameFrom } from "../../navigation";

export function BackLink({ to }: { to: RouteUrl }) {
  return (
    <Link
      href={to}
      className="back-link"
      onNavigate={(event) => {
        if (!cameFrom(new URL(to, location.href).pathname)) return;
        event.preventDefault();
        history.back();
      }}
    >
      <svg
        className="back-link-icon"
        viewBox="0 0 24 24"
        width="20"
        height="20"
        aria-hidden="true"
        focusable="false"
      >
        <path
          d="M15 5l-7 7 7 7"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <span className="back-link-label">戻る</span>
    </Link>
  );
}
