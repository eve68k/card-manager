import type { Page } from "@playwright/test";

export async function open(page: Page, path: string) {
  await page.goto(path, { waitUntil: "networkidle" });
}
