import type { NavigationState } from "void/pages-client";

export function isLeavingPage(navigation: NavigationState, currentPathname: string): boolean {
  return (
    navigation.state === "loading" &&
    navigation.location !== null &&
    navigation.location.pathname !== currentPathname
  );
}
