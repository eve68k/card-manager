import { GlobalRegistrator } from "@happy-dom/global-registrator";
import type { ReactNode } from "react";

if (!GlobalRegistrator.isRegistered) GlobalRegistrator.register({ url: "http://localhost/" });
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const { act } = await import("react");
const { createRoot } = await import("react-dom/client");

export { act };

export async function render(node: ReactNode) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => root.render(node));
  return {
    container,
    button: (name: string) => {
      const found = [...container.querySelectorAll("button")].find((b) =>
        b.textContent?.includes(name),
      );
      if (!found) throw new Error(`button not found: ${name}`);
      return found;
    },
    unmount: () => act(() => root.unmount()),
  };
}

export async function click(element: HTMLElement) {
  await act(async () => element.click());
}

export function deferred() {
  let resolve!: () => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}
