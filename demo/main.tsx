import { createRoot } from "react-dom/client";
import { openBindings } from "./bindings/index.ts";
import { DemoApp } from "./DemoApp/DemoApp.tsx";
import { createNavigator } from "./navigator.ts";
import { seedDemo } from "./seed.ts";
import { createDemoServer, type DemoServer } from "./server.ts";
import { setActionRouter } from "./shims/void-react.tsx";

function answerApiRequestsInBrowser(server: DemoServer) {
  const fetchFromNetwork = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const request = new Request(input, init);
    const { origin, pathname } = new URL(request.url);
    const forApp = origin === location.origin && pathname.startsWith("/api/");
    return forApp ? server(request) : fetchFromNetwork(request);
  };
}

async function start(container: HTMLElement) {
  const bindings = await openBindings();
  if (bindings.needsSeed) await seedDemo(bindings);
  const server = createDemoServer(bindings);
  answerApiRequestsInBrowser(server);

  const navigator = createNavigator(server);
  setActionRouter(navigator.routerAt(new URL(location.href)));
  await navigator.start();

  const resetData = async () => {
    await bindings.clear();
    sessionStorage.clear();
    location.assign(import.meta.env.BASE_URL);
  };
  createRoot(container).render(<DemoApp navigator={navigator} resetData={resetData} />);
}

const container = document.getElementById("demo");
if (!container) throw new Error("#demo が見つかりません");
start(container).catch((error: unknown) => {
  console.error(error);
  container.textContent =
    "デモを起動できませんでした。ページを再読み込みするか、新しいブラウザで開いてください。";
});
