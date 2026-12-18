import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { act, click, deferred, render } from "#shared/testing/dom.ts";
import { ConfirmDeleteButton } from "#shared/ui/ConfirmDeleteButton/ConfirmDeleteButton.tsx";
import { PendingButton } from "#shared/ui/PendingButton/PendingButton.tsx";
import { usePendingTask } from "#shared/forms/pending.ts";

afterEach(() => {
  document.body.innerHTML = "";
});

describe("PendingButton", () => {
  it("処理中でなければ押せて、スピナーを出さない", async () => {
    const { button } = await render(<PendingButton pending={false}>保存する</PendingButton>);
    expect(button("保存する").disabled).toBe(false);
    expect(button("保存する").getAttribute("aria-busy")).toBeNull();
    expect(button("保存する").querySelector(".spinner")).toBeNull();
  });

  it("処理中はボタン内にスピナーを出して押せなくする", async () => {
    const { button } = await render(<PendingButton pending>保存する</PendingButton>);
    expect(button("保存する").disabled).toBe(true);
    expect(button("保存する").getAttribute("aria-busy")).toBe("true");
    expect(button("保存する").querySelector(".spinner")).not.toBeNull();
  });
});

function TwoActions({ tasks }: { tasks: Record<"a" | "b", () => Promise<void>> }) {
  const task = usePendingTask<"a" | "b">();
  return (
    <>
      {(["a", "b"] as const).map((key) => (
        <PendingButton
          key={key}
          pending={task.isPending(key)}
          onClick={() => task.run(key, tasks[key])}
        >
          {key}
        </PendingButton>
      ))}
    </>
  );
}

describe("usePendingTask", () => {
  it("押したボタンだけが処理中になり、終わると元に戻る", async () => {
    const a = deferred();
    const { button } = await render(
      <TwoActions tasks={{ a: () => a.promise, b: async () => {} }} />,
    );

    await click(button("a"));
    expect(button("a").getAttribute("aria-busy")).toBe("true");
    expect(button("b").getAttribute("aria-busy")).toBeNull();

    await act(async () => a.resolve());
    expect(button("a").getAttribute("aria-busy")).toBeNull();
    expect(button("a").disabled).toBe(false);
  });

  it("処理中にもう一度実行しても、処理は1回しか走らない", async () => {
    const a = deferred();
    const task = vi.fn(() => a.promise);
    const { button } = await render(<TwoActions tasks={{ a: task, b: task }} />);

    await click(button("a"));
    await click(button("b"));
    expect(task).toHaveBeenCalledTimes(1);

    await act(async () => a.resolve());
  });

  it("処理が失敗しても処理中の表示が残らない", async () => {
    const a = deferred();
    const { button } = await render(
      <TwoActions tasks={{ a: () => a.promise, b: async () => {} }} />,
    );
    const unhandled = vi.fn();
    process.on("unhandledRejection", unhandled);

    await click(button("a"));
    await act(async () => a.reject(new Error("network")));

    expect(button("a").getAttribute("aria-busy")).toBeNull();
    process.off("unhandledRejection", unhandled);
  });
});

describe("ConfirmDeleteButton", () => {
  it("削除中はスピナーを出し、削除もやめるも押せなくする", async () => {
    const deletion = deferred();
    const onConfirm = vi.fn(() => deletion.promise);
    const { button } = await render(<ConfirmDeleteButton label="削除" onConfirm={onConfirm} />);

    await click(button("削除"));
    await click(button("本当に削除する"));
    await click(button("本当に削除する"));

    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(button("本当に削除する").querySelector(".spinner")).not.toBeNull();
    expect(button("本当に削除する").disabled).toBe(true);
    expect(button("やめる").disabled).toBe(true);

    await act(async () => deletion.resolve());
    expect(button("本当に削除する").disabled).toBe(false);
  });
});
