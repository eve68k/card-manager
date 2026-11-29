import { useState } from "react";
import { routeUrl } from "void/routes";
import { hasAvatar, unavatarUrl } from "../avatar";

function avatarSrc(service: string, handle: string): string | null {
  if (handle === "") return null;
  if (hasAvatar(service)) {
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
      // 外部の unavatar に、どの人物のページを見ているかを渡さない
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
    />
  );
}
