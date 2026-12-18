import { afterEach, describe, expect, it } from "vite-plus/test";
import { render } from "#shared/testing/dom.ts";
import { R2UsageIndicator } from "../src/components/R2UsageIndicator";

const mounted: { unmount: () => unknown }[] = [];
afterEach(async () => {
  for (const view of mounted.splice(0)) await view.unmount();
});

describe("R2UsageIndicator", () => {
  it("知らせることが無ければ何も表示しない", async () => {
    const view = await render(<R2UsageIndicator notices={[]} />);
    mounted.push(view);
    expect(view.container.innerHTML).toBe("");
  });

  it("閉じた状態の小さな印として表示し、件数を読み上げ用の名前に含める", async () => {
    const view = await render(
      <R2UsageIndicator
        notices={[
          { severity: "caution", text: "一つ目" },
          { severity: "caution", text: "二つ目" },
        ]}
      />,
    );
    mounted.push(view);
    const details = view.container.querySelector("details")!;
    expect(details.open).toBe(false);
    expect(details.querySelector("summary")!.getAttribute("aria-label")).toContain("2件");
    expect([...details.querySelectorAll('[role="status"] li')].map((li) => li.textContent)).toEqual(
      ["一つ目", "二つ目"],
    );
  });

  it("保存を止めている知らせが一つでもあれば、印を危険の色にする", async () => {
    const view = await render(
      <R2UsageIndicator
        notices={[
          { severity: "caution", text: "古い" },
          { severity: "danger", text: "止めた" },
        ]}
      />,
    );
    mounted.push(view);
    expect(view.container.querySelector("details")!.dataset.severity).toBe("danger");
  });

  it("注意だけなら、印を注意の色にする", async () => {
    const view = await render(
      <R2UsageIndicator notices={[{ severity: "caution", text: "残りわずか" }]} />,
    );
    mounted.push(view);
    expect(view.container.querySelector("details")!.dataset.severity).toBe("caution");
  });
});
