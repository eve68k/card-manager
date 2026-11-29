import { useState } from "react";
import { routeUrl } from "void/routes";
import { hasAvatar } from "../avatar";

export function SocialAvatar({ service, handle }: { service: string; handle: string }) {
  const [failed, setFailed] = useState(false);
  if (!hasAvatar(service) || handle === "" || failed) return null;

  return (
    <img
      className="social-avatar"
      src={routeUrl("/avatars/[service]/[handle]", { params: { service, handle } })}
      alt=""
      width={24}
      height={24}
      loading="lazy"
      onError={() => setFailed(true)}
    />
  );
}
