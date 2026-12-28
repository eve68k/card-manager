import { idleNavigationState, toUrlString, VoidActionError } from "void/pages-client";
import type { NavigationState } from "void/pages-client";
import { appPath, publicPath } from "./base-path.ts";
import type { DemoServer, PageData } from "./server.ts";
import type { Router } from "./shims/void-react.tsx";

export type View = {
  url: URL;
  result: { page: PageData } | { error: { status: number; message: string } };
  navigation: NavigationState;
};

type VisitOptions = NonNullable<Parameters<Router["visit"]>[1]>;

const SCROLL_KEY = "demoScrollY";
const CARD_IMAGE_PATH = /^\/card-images\//;

type FailureBody = { message?: string; errors?: Record<string, string> };

function currentAppUrl(): URL {
  return new URL(appPath(location.pathname) + location.search + location.hash, location.origin);
}

export function createNavigator(server: DemoServer) {
  const listeners = new Set<() => void>();
  const cardImageUrls = new Map<string, Promise<string>>();
  let latestVisit = 0;
  let view: View | null = null;

  function show(next: View) {
    view = next;
    for (const listener of listeners) listener();
  }

  function browserReadableImage(path: string): Promise<string> {
    const known = cardImageUrls.get(path);
    if (known) return known;
    const created = server(new Request(new URL(path, location.origin)))
      .then((response) => response.blob())
      .then((blob) => URL.createObjectURL(blob));
    cardImageUrls.set(path, created);
    return created;
  }

  async function withReadableImages(value: unknown): Promise<unknown> {
    if (typeof value === "string")
      return CARD_IMAGE_PATH.test(value) ? browserReadableImage(value) : value;
    if (Array.isArray(value)) return Promise.all(value.map(withReadableImages));
    if (typeof value !== "object" || value === null) return value;
    const entries = Object.entries(value).map(
      async ([key, item]) => [key, await withReadableImages(item)] as const,
    );
    return Object.fromEntries(await Promise.all(entries));
  }

  async function load(url: URL): Promise<View["result"]> {
    const response = await server(new Request(url));
    if (response.ok) return { page: (await withReadableImages(await response.json())) as PageData };
    const { message = "" } = (await response.json()) as FailureBody;
    return { error: { status: response.status, message } };
  }

  function begin(state: "loading" | "submitting", target: URL, method: "GET" | "POST"): number {
    if (view) {
      const navigation = { ...idleNavigationState(), state, location: target, method };
      show({ ...view, navigation: navigation as NavigationState });
    }
    return ++latestVisit;
  }

  async function open(
    target: URL,
    { history: entry, scrollY }: { history: "push" | "replace" | "keep"; scrollY: number | null },
  ): Promise<View["result"]> {
    const visit = begin("loading", target, "GET");
    const result = await load(target);
    if (visit !== latestVisit) return result;
    const address = publicPath(target.pathname) + target.search + target.hash;
    if (entry === "push") {
      history.replaceState({ ...history.state, [SCROLL_KEY]: window.scrollY }, "");
      history.pushState(null, "", address);
    }
    if (entry === "replace") history.replaceState(history.state, "", address);
    show({ url: target, result, navigation: idleNavigationState() });
    if (scrollY !== null) requestAnimationFrame(() => window.scrollTo(0, scrollY));
    return result;
  }

  async function submit(target: URL, options: VisitOptions): Promise<unknown> {
    const visit = begin("submitting", target, "POST");
    const response = await server(
      new Request(target, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(options.data ?? {}),
      }),
    );
    const redirected = response.headers.get("Location");
    if (response.ok || redirected) {
      const page = currentAppUrl();
      return redirected
        ? open(new URL(redirected, page), { history: "push", scrollY: 0 })
        : open(page, { history: "keep", scrollY: null });
    }
    if (visit === latestVisit && view) show({ ...view, navigation: idleNavigationState() });
    const body = (await response.json()) as FailureBody;
    throw new VoidActionError({
      body,
      message: body.message,
      status: response.status,
      statusText: "",
      url: target.href,
    });
  }

  function routerAt(url: URL): Router {
    const visit: Router["visit"] = (input, options = {}) => {
      const target = new URL(toUrlString(input), currentAppUrl());
      target.pathname = appPath(target.pathname);
      if ((options.method ?? "GET").toUpperCase() !== "GET") return submit(target, options);
      return open(target, {
        history: options.replace ? "replace" : "push",
        scrollY: options.preserveScroll ? null : 0,
      });
    };
    return {
      _hoverDelay: 0,
      url,
      path: url.pathname,
      query: url.searchParams,
      params: {},
      page: null,
      visit,
      refresh: () => open(currentAppUrl(), { history: "keep", scrollY: null }),
      prefetch: async () => undefined,
      flush: () => undefined,
      flushAll: () => undefined,
      isPrefetched: () => false,
    };
  }

  return {
    routerAt,
    getView: () => view,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    async start() {
      history.scrollRestoration = "manual";
      window.addEventListener("popstate", () => {
        const scrollY = (history.state as Record<string, number> | null)?.[SCROLL_KEY] ?? 0;
        void open(currentAppUrl(), { history: "keep", scrollY });
      });
      await open(currentAppUrl(), { history: "keep", scrollY: null });
    },
  };
}

export type Navigator = ReturnType<typeof createNavigator>;
