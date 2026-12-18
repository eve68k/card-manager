import { Link } from "@void/react";
import type { RouteUrl } from "void/routes";
import { cameFrom } from "../navigation";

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
      <span aria-hidden="true">‹</span>
      戻る
    </Link>
  );
}
