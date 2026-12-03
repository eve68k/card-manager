import { afterEach, describe, expect, it } from "vite-plus/test";
import { render } from "./dom";
import { R2UsageBanner } from "../src/components/R2UsageBanner";

const mounted: { unmount: () => unknown }[] = [];
afterEach(async () => {
  for (const view of mounted.splice(0)) await view.unmount();
});

describe("R2UsageBanner", () => {
  it("知らせることが無ければ何も表示しない", async () => {
    const view = await render(<R2UsageBanner notices={[]} />);
    mounted.push(view);
    expect(view.container.innerHTML).toBe("");
  });

  it("知らせることをstatusとして並べて表示する", async () => {
    const view = await render(<R2UsageBanner notices={["一つ目", "二つ目"]} />);
    mounted.push(view);
    const banner = view.container.querySelector('[role="status"]');
    expect([...banner!.querySelectorAll("p")].map((p) => p.textContent)).toEqual([
      "一つ目",
      "二つ目",
    ]);
  });
});
