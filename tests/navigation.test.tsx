import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { ReactNode } from "react";
import { render } from "#shared/testing/dom.ts";
import { isLeavingPage, parentPage } from "#shared/navigation.ts";

const navigation = vi.hoisted(() => ({
  current: { state: "idle", location: null, method: null } as {
    state: "idle" | "loading" | "submitting";
    location: URL | null;
    method: "GET" | "POST" | null;
  },
}));

const currentUrl = vi.hoisted(() => ({ current: "http://localhost/events" }));

const shared = vi.hoisted(() => ({
  current: { r2Notices: [] as { severity: "caution" | "danger"; text: string }[] },
}));

vi.mock("@void/react", () => ({
  Link: ({
    href,
    className,
    children,
  }: {
    href: string;
    className?: string;
    children: ReactNode;
  }) => (
    <a href={href} className={className}>
      {children}
    </a>
  ),
  useNavigation: () => navigation.current,
  useRouter: () => ({ url: new URL(currentUrl.current) }),
  useShared: () => shared.current,
}));

vi.mock("../pages/style.css", () => ({}));

const { default: Layout } = await import("../pages/layout");

function loadingTo(path: string) {
  return { state: "loading", location: new URL(path, "http://localhost"), method: "GET" } as const;
}

afterEach(() => {
  document.body.innerHTML = "";
  navigation.current = { state: "idle", location: null, method: null };
  shared.current = { r2Notices: [] };
  currentUrl.current = "http://localhost/events";
});

describe("isLeavingPage", () => {
  it("別のページを読み込んでいる間だけ true を返す", () => {
    expect(isLeavingPage(loadingTo("/contacts/1"), "/")).toBe(true);
    expect(isLeavingPage(loadingTo("/?tag=Rust"), "/")).toBe(false);
    expect(isLeavingPage({ state: "idle", location: null, method: null }, "/")).toBe(false);
    expect(
      isLeavingPage(
        { state: "submitting", location: new URL("http://localhost/contacts/new"), method: "POST" },
        "/",
      ),
    ).toBe(false);
  });
});

describe("parentPage", () => {
  it("下層の画面には、戻り先として決まった親の画面を返す", () => {
    expect(parentPage("/contacts/new")).toBe("/");
    expect(parentPage("/contacts/12")).toBe("/");
    expect(parentPage("/contacts/12/edit")).toBe("/contacts/12");
    expect(parentPage("/events/3")).toBe("/events");
  });

  it("一覧の画面には戻り先がない", () => {
    expect(parentPage("/")).toBeNull();
    expect(parentPage("/events")).toBeNull();
  });
});

describe("Layout", () => {
  it("下層の画面では、ヘッダーの左端にアプリ名の代わりに親の画面への戻るリンクを出す", async () => {
    currentUrl.current = "http://localhost/contacts/12/edit";
    const { container } = await render(<Layout>編集</Layout>);
    const header = container.querySelector("header");
    const first = header?.firstElementChild;
    expect(first?.textContent).toBe("戻る");
    expect(first?.getAttribute("href")).toBe("/contacts/12");
    expect(header?.textContent).not.toContain("名刺管理");
  });

  it.each(["http://localhost/", "http://localhost/?tag=Rust", "http://localhost/events"])(
    "一覧の画面 %s では、戻るリンクを出さず、アプリ名を出す",
    async (url) => {
      currentUrl.current = url;
      const { container } = await render(<Layout>一覧</Layout>);
      expect(container.querySelector(".back-link")).toBeNull();
      expect(
        [...container.querySelectorAll("a")].some((a) => a.textContent?.includes("戻る")),
      ).toBe(false);
      expect(container.querySelector("header")?.textContent).toContain("名刺管理");
    },
  );

  it("別のページを読み込んでいる間は、内容の上に読み込み中の表示を出す", async () => {
    navigation.current = loadingTo("/events/1");
    const { container } = await render(<Layout>イベント一覧</Layout>);
    expect(container.querySelector('[role="status"]')?.textContent).toBe("読み込み中…");
    expect(container.querySelector("main")?.getAttribute("aria-busy")).toBe("true");
  });

  it("同じページの絞り込み中は、読み込み中の表示を出さない", async () => {
    navigation.current = loadingTo("/events?page=2");
    const { container } = await render(<Layout>イベント一覧</Layout>);
    expect(container.querySelector('[role="status"]')).toBeNull();
    expect(container.querySelector("main")?.getAttribute("aria-busy")).toBeNull();
  });

  it("画像の保存容量の知らせがあれば、ヘッダーに印を出し、本文には出さない", async () => {
    shared.current = { r2Notices: [{ severity: "caution", text: "残りわずか" }] };
    const { container } = await render(<Layout>イベント一覧</Layout>);
    expect(container.querySelector("header details")?.textContent).toContain("残りわずか");
    expect(container.querySelector("main")?.textContent).toBe("イベント一覧");
  });

  it("知らせが無ければ、ヘッダーに印を出さない", async () => {
    const { container } = await render(<Layout>イベント一覧</Layout>);
    expect(container.querySelector("header details")).toBeNull();
  });
});
