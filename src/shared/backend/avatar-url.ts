import { routeUrl } from "void/routes";

export function serverFetchedAvatarUrl(service: string, handle: string): string | null {
  return routeUrl("/avatars/[service]/[handle]", { params: { service, handle } });
}
