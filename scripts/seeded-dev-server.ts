import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

const SERVER_START_TIMEOUT_MS = 120_000;
const POLL_INTERVAL_MS = 500;

export type SeededDevServer = { origin: string; close: () => void };

function projectFiles(root: string): string[] {
  return execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard", "-z"], {
    cwd: root,
    encoding: "utf8",
  })
    .split("\0")
    .filter(Boolean);
}

function isolatedCopy(root: string): string {
  const copy = mkdtempSync(join(tmpdir(), "card-manager-seeded-"));
  for (const file of projectFiles(root)) {
    mkdirSync(dirname(join(copy, file)), { recursive: true });
    try {
      copyFileSync(join(root, file), join(copy, file));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
  }
  symlinkSync(join(root, "node_modules"), join(copy, "node_modules"));
  return copy;
}

function freePort(): Promise<number> {
  return new Promise((resolvePort, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      server.close(() => {
        if (typeof address === "object" && address) resolvePort(address.port);
        else reject(new Error("空いているポートを取得できませんでした"));
      });
    });
  });
}

async function waitUntilServing(url: string, server: ChildProcess, log: () => string) {
  const deadline = Date.now() + SERVER_START_TIMEOUT_MS;
  while (Date.now() < deadline) {
    if (server.exitCode !== null) throw new Error(`dev サーバーが終了しました\n${log()}`);
    try {
      await fetch(url);
      return;
    } catch {
      await new Promise((wait) => setTimeout(wait, POLL_INTERVAL_MS));
    }
  }
  throw new Error(`dev サーバーが起動しませんでした\n${log()}`);
}

function stop(server: ChildProcess): void {
  if (server.pid === undefined || server.exitCode !== null) return;
  try {
    process.kill(-server.pid, "SIGTERM");
  } catch {
    server.kill("SIGTERM");
  }
}

export async function startSeededDevServer(root: string): Promise<SeededDevServer> {
  const copy = isolatedCopy(root);
  const removeCopy = () => rmSync(copy, { recursive: true, force: true });
  const bin = (name: string) => join(copy, "node_modules", ".bin", name);
  let server: ChildProcess | undefined;
  try {
    execFileSync(bin("void"), ["prepare"], { cwd: copy, stdio: "ignore" });
    execFileSync(bin("void"), ["db", "seed", "--yes"], { cwd: copy, stdio: "ignore" });

    const port = await freePort();
    const origin = `http://127.0.0.1:${port}`;
    let output = "";
    server = spawn(bin("vp"), ["dev", "--host", "127.0.0.1", "--port", String(port)], {
      cwd: copy,
      detached: true,
      stdio: ["ignore", "pipe", "pipe"],
    });
    server.stdout?.on("data", (chunk) => (output += chunk));
    server.stderr?.on("data", (chunk) => (output += chunk));
    await waitUntilServing(origin, server, () => output);

    const running = server;
    return {
      origin,
      close: () => {
        stop(running);
        removeCopy();
      },
    };
  } catch (error) {
    if (server) stop(server);
    removeCopy();
    throw error;
  }
}
