import { expect, test } from "@playwright/test";
import { open } from "./app.ts";

test("イベントを作成すると一覧に出て、そこから詳細を開ける", async ({ page }) => {
  await open(page, "/events");
  await page.getByRole("button", { name: "イベントを追加" }).click();
  const dialog = page.getByRole("dialog", { name: "イベントを追加" });
  await dialog.getByLabel("イベント名").fill("E2E カンファレンス");
  await dialog.getByLabel("場所").fill("大阪");
  await dialog.getByRole("button", { name: "作成する" }).click();

  await expect(dialog).toBeHidden();
  const created = page.getByRole("link", { name: /E2E カンファレンス/ });
  await expect(created).toBeVisible();
  await expect(created).toContainText("大阪");

  await created.click();
  await expect(page).toHaveURL(/\/events\/\d+$/);
  await expect(page.getByRole("heading", { name: "E2E カンファレンス" })).toBeVisible();
  await expect(page.getByText("大阪")).toBeVisible();
});

test("イベント追加のポップアップはキャンセルで閉じ、作成されない", async ({ page }) => {
  await open(page, "/events");
  await page.getByRole("button", { name: "イベントを追加" }).click();
  const dialog = page.getByRole("dialog", { name: "イベントを追加" });
  await dialog.getByLabel("イベント名").fill("E2E 作らないイベント");
  await dialog.getByRole("button", { name: "キャンセル" }).click();

  await expect(dialog).toBeHidden();
  await expect(page.getByRole("link", { name: /E2E 作らないイベント/ })).toBeHidden();
});

for (const width of [375, 390]) {
  test(`幅${width}pxでも、イベント追加のポップアップの開始日と終了日が枠からはみ出さない`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 800 });
    await open(page, "/events");
    await page.getByRole("button", { name: "イベントを追加" }).click();
    const dialog = page.getByRole("dialog", { name: "イベントを追加" });
    const frame = await dialog.boundingBox();
    for (const label of ["開始日", "終了日"]) {
      const box = await dialog.getByLabel(label).boundingBox();
      expect(box!.x).toBeGreaterThanOrEqual(frame!.x);
      expect(box!.x + box!.width).toBeLessThanOrEqual(frame!.x + frame!.width);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  });
}

test("イベントの詳細で編集して保存すると、詳細・再読み込み後・一覧のどれにも変更が残る", async ({
  page,
}) => {
  await open(page, "/events");
  await page.getByRole("link", { name: /Rust Meetup #42/ }).click();
  await expect(page.getByRole("heading", { name: "Rust Meetup #42" })).toBeVisible();
  await page.getByRole("button", { name: "編集" }).click();

  const name = page.getByLabel("イベント名");
  await expect(name).toHaveValue("Rust Meetup #42");
  await name.fill("Rust Meetup #43");
  await expect(name).toHaveValue("Rust Meetup #43");
  await page.getByLabel("場所").fill("渋谷ストリーム");
  await page.getByRole("button", { name: "保存する" }).click();

  await expect(page.getByRole("heading", { name: "Rust Meetup #43" })).toBeVisible();
  await expect(page.getByText("渋谷ストリーム")).toBeVisible();
  await expect(page.getByRole("button", { name: "保存する" })).toBeHidden();

  await page.reload({ waitUntil: "networkidle" });
  await expect(page.getByRole("heading", { name: "Rust Meetup #43" })).toBeVisible();
  await expect(page.getByText("渋谷ストリーム")).toBeVisible();

  await page.getByRole("link", { name: "イベント", exact: true }).click();
  await expect(page.getByRole("link", { name: /Rust Meetup #43/ })).toContainText("渋谷ストリーム");
  await expect(page.getByRole("link", { name: /Rust Meetup #42/ })).toBeHidden();
});

test("イベントを詳細で削除すると一覧から消え、紐づけていた人物は消えずに残る", async ({ page }) => {
  await open(page, "/events");
  await page.getByRole("button", { name: "イベントを追加" }).click();
  await page.getByLabel("イベント名").fill("E2E 削除するイベント");
  await page.getByRole("button", { name: "作成する" }).click();
  await expect(page.getByRole("link", { name: /E2E 削除するイベント/ })).toBeVisible();

  await open(page, "/contacts/new");
  await page.getByLabel("名前").fill("高橋 残る");
  await page.getByRole("checkbox", { name: /E2E 削除するイベント/ }).check();
  await page.getByRole("button", { name: "登録する" }).click();
  await expect(page.getByRole("heading", { name: "高橋 残る" })).toBeVisible();
  const contactUrl = new URL(page.url()).pathname;

  await page.getByRole("link", { name: "イベント", exact: true }).click();
  await page.getByRole("link", { name: /E2E 削除するイベント/ }).click();
  await expect(page.getByRole("heading", { name: "E2E 削除するイベント" })).toBeVisible();
  await expect(page.getByRole("link", { name: /高橋 残る/ })).toBeVisible();

  await page.getByRole("button", { name: "削除" }).click();
  await page.getByRole("button", { name: "本当に削除する" }).click();

  await expect(page).toHaveURL(/\/events$/);
  await expect(page.getByRole("link", { name: /Rust Meetup/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /E2E 削除するイベント/ })).toBeHidden();

  await open(page, contactUrl);
  await expect(page.getByRole("heading", { name: "高橋 残る" })).toBeVisible();
  await expect(page.getByText("E2E 削除するイベント")).toBeHidden();
});
