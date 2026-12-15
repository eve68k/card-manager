import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { chromium } from "playwright";
import { startSeededDevServer } from "./seeded-dev-server.ts";

export const SCREENSHOT_DIR = ".screenshots";
export const MANIFEST_FILE = "manifest.json";
export const PHONE_VIEWPORT = { width: 390, height: 844 };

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

async function capture(origin: string, targets: readonly Screenshot[], outputDir: string) {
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
}

async function main(): Promise<void> {
  const targets = screenshotTargets(process.argv.slice(2));
  const root = resolve(".");
  const outputDir = join(root, SCREENSHOT_DIR);
  rmSync(outputDir, { recursive: true, force: true });
  mkdirSync(outputDir, { recursive: true });

  const server = await startSeededDevServer(root);
  try {
    await capture(server.origin, targets, outputDir);
  } finally {
    server.close();
  }
  writeFileSync(join(outputDir, MANIFEST_FILE), `${JSON.stringify(targets, null, 2)}\n`);
  for (const { page, file } of targets) console.log(`${page}\t${join(outputDir, file)}`);
}

if (import.meta.main) await main();
