import { resolve } from "node:path";
import { startDemoLikeGitHubPages } from "../scripts/demo-server.ts";
import { startSeededDevServer } from "../scripts/seeded-dev-server.ts";

export default async function globalSetup() {
  const demo = await startDemoLikeGitHubPages(resolve("."));
  try {
    const server = await startSeededDevServer(resolve("."));
    process.env.E2E_BASE_URL = server.origin;
    process.env.E2E_DEMO_URL = demo.url;
    return () => {
      server.close();
      demo.close();
    };
  } catch (error) {
    demo.close();
    throw error;
  }
}
