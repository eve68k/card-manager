import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";

const BASE = "/card-manager/";

const CONTENT_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".wasm": "application/wasm",
};

export type DemoSite = { url: string; close: () => void };

export async function startDemoLikeGitHubPages(root: string): Promise<DemoSite> {
  const site = mkdtempSync(join(tmpdir(), "card-manager-demo-"));
  const removeSite = () => rmSync(site, { recursive: true, force: true });
  try {
    execFileSync(
      join(root, "node_modules", ".bin", "vp"),
      ["build", "--config", "demo/vite.config.ts", "--outDir", site],
      { cwd: root, stdio: "pipe", env: { ...process.env, DEMO_BASE_PATH: BASE } },
    );
  } catch (error) {
    removeSite();
    throw error;
  }

  const server = createServer((request, response) => {
    const { pathname } = new URL(request.url ?? "/", "http://localhost");
    const requested = pathname.startsWith(BASE) ? pathname.slice(BASE.length) || "index.html" : "";
    const file = join(site, requested);
    const found =
      requested !== "" && file.startsWith(site) && existsSync(file) && statSync(file).isFile();
    const served = found ? file : join(site, "404.html");
    response.writeHead(found ? 200 : 404, { "Content-Type": CONTENT_TYPES[extname(served)] ?? "" });
    response.end(readFileSync(served));
  });
  await new Promise<void>((listening) => server.listen(0, "127.0.0.1", listening));
  const address = server.address();
  if (typeof address !== "object" || !address) throw new Error("デモのサーバーを起動できません");
  return {
    url: `http://127.0.0.1:${address.port}${BASE}`,
    close: () => {
      server.closeAllConnections();
      server.close();
      removeSite();
    },
  };
}
