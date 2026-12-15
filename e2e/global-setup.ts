import { resolve } from "node:path";
import { startSeededDevServer } from "../scripts/seeded-dev-server.ts";

export default async function globalSetup() {
  const server = await startSeededDevServer(resolve("."));
  process.env.E2E_BASE_URL = server.origin;
  return server.close;
}
