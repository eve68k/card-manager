import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { ReactNode } from "react";
import { render } from "./dom";
import { isLeavingPage } from "../src/navigation";

const navigation = vi.hoisted(() => ({
  current: { state: "idle", location: null, method: null } as {
    state: "idle" | "loading" | "submitting";
    location: URL | null;
    method: "GET" | "POST" | null;
  },
}));

const shared = vi.hoisted(() => ({
  current: { r2Notices: [] as { severity: "caution" | "danger"; text: string }[] },
}));

vi.mock("@void/react", () => ({
  Link: ({ href, children }: { href: string; children: ReactNode }) => (
    <a href={href}>{children}</a>
  ),
  useNavigation: () => navigation.current,
  useRouter: () => ({ url: new URL("http://localhost/events") }),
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

describe("Layout", () => {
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
