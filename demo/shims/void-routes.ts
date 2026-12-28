import { routeUrl as voidRouteUrl } from "void/routes";

const GITHUB_AVATAR = /^\/avatars\/github\/([^/]+)$/;

export function routeUrl(...args: Parameters<typeof voidRouteUrl>): string {
  const url: string = voidRouteUrl(...args);
  const [, handle] = GITHUB_AVATAR.exec(url) ?? [];
  return handle === undefined ? url : `https://github.com/${handle}.png?size=96`;
}
