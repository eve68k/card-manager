import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { chromium } from "playwright";

export const SCREENSHOT_DIR = ".screenshots";
export const MANIFEST_FILE = "manifest.json";
export const PHONE_VIEWPORT = { width: 390, height: 844 };

const SERVER_START_TIMEOUT_MS = 120_000;
const POLL_INTERVAL_MS = 500;

export type Screenshot = { page: string; file: string };

export function screenshotFileName(page: string): string {
  const slug = page
    .replace(/[?#].*$/, "")
    .split("/")
    .filter(Boolean)
    .join("-")
    .replace(/[^\w.-]/g, "_");
  return `${slug || "index"}.png`;
}

export function screenshotTargets(pages: readonly string[]): Screenshot[] {
  if (pages.length === 0) throw new Error("撮るページのパスを引数で渡してください (例: / /events)");
  const targets = pages.map((page) => {
    if (!page.startsWith("/")) throw new Error(`パスは / から始めてください: ${page}`);
    return { page, file: screenshotFileName(page) };
  });
  const files = targets.map(({ file }) => file);
  const duplicated = files.filter((file, index) => files.indexOf(file) !== index);
  if (duplicated.length > 0) throw new Error(`同じファイル名になるパスがあります: ${duplicated}`);
  return targets;
}

function projectFiles(root: string): string[] {
  return execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard", "-z"], {
    cwd: root,
    encoding: "utf8",
  })
    .split("\0")
    .filter(Boolean);
}

function isolatedCopy(root: string): string {
  const copy = mkdtempSync(join(tmpdir(), "card-manager-screenshot-"));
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

async function capture(copy: string, targets: readonly Screenshot[], outputDir: string) {
  const bin = (name: string) => join(copy, "node_modules", ".bin", name);
  execFileSync(bin("void"), ["prepare"], { cwd: copy, stdio: "ignore" });
  execFileSync(bin("void"), ["db", "seed", "--yes"], { cwd: copy, stdio: "ignore" });

  const port = await freePort();
  const origin = `http://127.0.0.1:${port}`;
  let output = "";
  const server = spawn(bin("vp"), ["dev", "--host", "127.0.0.1", "--port", String(port)], {
    cwd: copy,
    detached: true,
    stdio: ["ignore", "pipe", "pipe"],
  });
  server.stdout?.on("data", (chunk) => (output += chunk));
  server.stderr?.on("data", (chunk) => (output += chunk));

  try {
    await waitUntilServing(origin, server, () => output);
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage({ viewport: PHONE_VIEWPORT, deviceScaleFactor: 2 });
      for (const target of targets) {
        const response = await page.goto(`${origin}${target.page}`, { waitUntil: "networkidle" });
        if (!response?.ok()) {
          throw new Error(`${target.page} が ${response?.status() ?? "応答なし"} を返しました`);
        }
        await page.screenshot({ path: join(outputDir, target.file), fullPage: true });
      }
    } finally {
      await browser.close();
    }
  } finally {
    stop(server);
  }
}

async function main(): Promise<void> {
  const targets = screenshotTargets(process.argv.slice(2));
  const root = resolve(".");
  const outputDir = join(root, SCREENSHOT_DIR);
  rmSync(outputDir, { recursive: true, force: true });
  mkdirSync(outputDir, { recursive: true });

  const copy = isolatedCopy(root);
  try {
    await capture(copy, targets, outputDir);
  } finally {
    rmSync(copy, { recursive: true, force: true });
  }
  writeFileSync(join(outputDir, MANIFEST_FILE), `${JSON.stringify(targets, null, 2)}\n`);
  for (const { page, file } of targets) console.log(`${page}\t${join(outputDir, file)}`);
}

if (import.meta.main) await main();
