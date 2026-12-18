import "./SocialAvatar.css";
import { useState } from "react";
import { routeUrl } from "void/routes";
import { isServerFetchedAvatarService, unavatarUrl } from "../avatar";

function avatarSrc(service: string, handle: string): string | null {
  if (handle === "") return null;
  if (isServerFetchedAvatarService(service)) {
    return routeUrl("/avatars/[service]/[handle]", { params: { service, handle } });
  }
  return unavatarUrl(service, handle);
}

export function SocialAvatar({ service, handle }: { service: string; handle: string }) {
  const [failed, setFailed] = useState(false);
  const src = avatarSrc(service, handle);
  if (!src || failed) return null;

  return (
    <img
      className="social-avatar"
      src={src}
      alt=""
      width={24}
      height={24}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
    />
  );
}
