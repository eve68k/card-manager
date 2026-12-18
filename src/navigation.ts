import { routeUrl, type RouteUrl } from "void/routes";
import type { NavigationState } from "void/pages-client";

export function isLeavingPage(navigation: NavigationState, currentPathname: string): boolean {
  return (
    navigation.state === "loading" &&
    navigation.location !== null &&
    navigation.location.pathname !== currentPathname
  );
}

export function parentPage(pathname: string): RouteUrl | null {
  if (pathname === "/contacts/new") return "/";
  const contactEdit = /^\/contacts\/(\d+)\/edit$/.exec(pathname);
  if (contactEdit) return routeUrl("/contacts/[id]", { params: { id: Number(contactEdit[1]) } });
  if (/^\/contacts\/\d+$/.test(pathname)) return "/";
  if (/^\/events\/\d+$/.test(pathname)) return "/events";
  return null;
}

const PREVIOUS_PAGE_KEY = "cardManagerPreviousPage";

type HistoryWithPreviousPage = { [PREVIOUS_PAGE_KEY]?: string | null } | null;

export function rememberPreviousPage(previous: string | null): void {
  const state = history.state as HistoryWithPreviousPage;
  if (state && PREVIOUS_PAGE_KEY in state) return;
  history.replaceState({ ...state, [PREVIOUS_PAGE_KEY]: previous }, "");
}

export function cameFrom(pathname: string): boolean {
  const previous = (history.state as HistoryWithPreviousPage)?.[PREVIOUS_PAGE_KEY];
  return typeof previous === "string" && new URL(previous, location.href).pathname === pathname;
}
