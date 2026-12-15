import { expect, test } from "@playwright/test";
import { open } from "./app.ts";

test("イベントを作成すると一覧に出て、そこから詳細を開ける", async ({ page }) => {
  await open(page, "/events");
  await page.getByRole("button", { name: "＋ 追加" }).click();
  await page.getByLabel("イベント名").fill("E2E カンファレンス");
  await page.getByLabel("場所").fill("大阪");
  await page.getByRole("button", { name: "作成する" }).click();

  const created = page.getByRole("link", { name: /E2E カンファレンス/ });
  await expect(created).toBeVisible();
  await expect(created).toContainText("大阪");
  await expect(page.getByRole("button", { name: "作成する" })).toBeHidden();

  await created.click();
  await expect(page).toHaveURL(/\/events\/\d+$/);
  await expect(page.getByRole("heading", { name: "E2E カンファレンス" })).toBeVisible();
  await expect(page.getByText("大阪")).toBeVisible();
});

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
