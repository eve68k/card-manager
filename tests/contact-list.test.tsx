import { describe, expect, it, vi } from "vite-plus/test";
import { render } from "#shared/testing/dom.ts";

vi.mock("@void/react", () => ({
  Link: ({ children, className }: { children: unknown; className?: string }) => (
    <a className={className}>{children as never}</a>
  ),
}));
vi.mock("void/routes", () => ({ routeUrl: () => "/contacts/1" }));

const { ContactList } = await import("../src/components/ContactList");

const contact = { id: 1, name: "山田 花子", affiliation: "", tags: [], events: [] };

describe("ContactList", () => {
  it("名刺の画像が無い人には、名刺なしの印を付ける", async () => {
    const { container } = await render(
      <ContactList contacts={[{ ...contact, hasCardImage: false }]} />,
    );
    expect(container.querySelector(".no-card-image")?.textContent).toBe("名刺なし");
  });

  it("名刺の画像がある人には印を付けない", async () => {
    const { container } = await render(
      <ContactList contacts={[{ ...contact, hasCardImage: true }]} />,
    );
    expect(container.querySelector(".no-card-image")).toBeNull();
  });
});
