import { test, type Page } from "@playwright/test";

export async function open(page: Page, path: string) {
  const { pathname: base } = new URL(test.info().project.use.baseURL ?? "http://localhost/");
  const underBase = path.startsWith("/") && !path.startsWith(base) ? base + path.slice(1) : path;
  await page.goto(underBase, { waitUntil: "networkidle" });
}
