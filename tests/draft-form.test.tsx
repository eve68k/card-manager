import { RouterContext } from "@void/react";
import type { ComponentProps, ReactElement } from "react";
import { VoidActionError } from "void/pages-client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { act, click, render } from "#shared/testing/dom.ts";
import EditContactPage from "../pages/contacts/[id]/edit";
import NewContactPage from "../pages/contacts/new";
import EventPage from "../pages/events/[id]";
import EventsPage from "../pages/events";

type Router = ComponentProps<typeof RouterContext.Provider>["value"];

const visit = vi.fn<(url: string) => Promise<unknown>>();

function withRouter(page: ReactElement) {
  const router = {
    visit,
    prefetch: vi.fn(),
    url: new URL("http://localhost/"),
  } as unknown as Router;
  return <RouterContext.Provider value={router}>{page}</RouterContext.Provider>;
}

async function typeInto(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  await act(async () => {
    setter.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

function nameInput(container: HTMLElement) {
  const input = container.querySelector<HTMLInputElement>(
    "#new-event-name, #edit-event-name, #contact-name",
  );
  if (!input) throw new Error("name input not found");
  return input;
}

function alertText(container: HTMLElement) {
  return [...container.querySelectorAll('[role="alert"]')].map((e) => e.textContent).join("\n");
}

function savedDrafts() {
  return Object.keys(sessionStorage).filter((key) => key.startsWith("draft:")).length;
}

const event = { id: 7, name: "技術書典", date: "2026-11-01", endDate: null, place: "池袋" };

const forms: {
  title: string;
  page: () => ReactElement;
  open?: string;
  submit: string;
}[] = [
  {
    title: "イベントの作成",
    page: () => <EventsPage events={[]} />,
    open: "＋",
    submit: "作成する",
  },
  {
    title: "イベントの編集",
    page: () => <EventPage event={{ ...event, contactCount: 0 } as never} contacts={[]} />,
    open: "編集",
    submit: "保存する",
  },
  {
    title: "人物の登録",
    page: () => <NewContactPage events={[]} />,
    submit: "登録する",
  },
  {
    title: "人物の編集",
    page: () => (
      <EditContactPage
        id={3}
        events={[]}
        cardImageUrl={null}
        initial={{
          name: "山田 花子",
          affiliation: "",
          memo: "",
          tags: "",
          eventIds: [],
          socialLinks: [],
        }}
      />
    ),
    submit: "保存する",
  },
];

async function openForm(form: (typeof forms)[number]) {
  const view = await render(withRouter(form.page()));
  if (form.open) await click(view.button(form.open));
  return view;
}

beforeEach(() => {
  sessionStorage.clear();
  visit.mockReset();
});

afterEach(() => {
  document.body.innerHTML = "";
});

describe.each(forms)("$title のフォーム", (form) => {
  it("サーバーエラーで保存できなかったら、エラーを表示して入力内容を残す", async () => {
    visit.mockRejectedValue(
      new VoidActionError({
        body: null,
        status: 500,
        statusText: "Internal Server Error",
        url: "/",
      }),
    );
    const view = await openForm(form);

    await typeInto(nameInput(view.container), "再送したい名前");
    await click(view.button(form.submit));

    expect(alertText(view.container)).toContain("サーバーでエラーが起きたため保存できませんでした");
    expect(nameInput(view.container).value).toBe("再送したい名前");
    expect(view.button(form.submit).disabled).toBe(false);
  });

  it("サーバーエラーのあとにそのまま再送信できる", async () => {
    visit
      .mockRejectedValueOnce(
        new VoidActionError({ body: null, status: 502, statusText: "Bad Gateway", url: "/" }),
      )
      .mockResolvedValueOnce({});
    const view = await openForm(form);

    await typeInto(nameInput(view.container), "再送したい名前");
    await click(view.button(form.submit));
    await click(view.button(form.submit));

    expect(visit).toHaveBeenCalledTimes(2);
    expect(alertText(view.container)).toBe("");
  });

  it("通信に失敗したら、エラーを表示し、入力に戻ると入力内容が残っている", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    visit.mockRejectedValue(new TypeError("Failed to fetch"));
    const view = await openForm(form);

    await typeInto(nameInput(view.container), "通信が切れた名前");
    await click(view.button(form.submit));

    expect(alertText(view.container)).toContain("通信に失敗したため保存できませんでした");
    await click(view.button("入力に戻る"));
    expect(nameInput(view.container).value).toBe("通信が切れた名前");
  });

  it("送信前にページを読み込み直しても、入力内容を復元して知らせる", async () => {
    const first = await openForm(form);
    await typeInto(nameInput(first.container), "読み込み直す前の名前");
    await first.unmount();

    const reloaded = await render(withRouter(form.page()));

    expect(nameInput(reloaded.container).value).toBe("読み込み直す前の名前");
    expect(reloaded.container.textContent).toContain("送信できなかった入力内容を復元しました");
  });

  it("復元した入力内容を破棄すると、元の値に戻る", async () => {
    const first = await openForm(form);
    const original = nameInput(first.container).value;
    await typeInto(nameInput(first.container), "破棄する名前");
    await first.unmount();

    const reloaded = await render(withRouter(form.page()));
    await click(reloaded.button("破棄する"));

    expect(nameInput(reloaded.container).value).toBe(original);
    expect(savedDrafts()).toBe(0);
  });

  it("保存に成功したら、一時保存した入力内容を消す", async () => {
    visit.mockResolvedValue({});
    const view = await openForm(form);

    await typeInto(nameInput(view.container), "保存できた名前");
    expect(savedDrafts()).toBe(1);
    await click(view.button(form.submit));

    expect(savedDrafts()).toBe(0);
  });
});
