import { expect, test } from "@playwright/test";
import { open } from "./app.ts";

test("絞り込んだ一覧から開いた人物の詳細で戻ると、絞り込んだままの一覧に戻る", async ({ page }) => {
  await open(page, "/");
  await page.getByRole("searchbox", { name: "検索キーワード" }).fill("WebAssembly");
  await page.getByRole("button", { name: "検索" }).click();
  await expect(page).toHaveURL(/[?&]q=WebAssembly/);

  await page.getByRole("link", { name: /佐藤 太郎/ }).click();
  await expect(page.getByRole("heading", { name: "佐藤 太郎" })).toBeVisible();
  await page.getByRole("link", { name: "戻る" }).click();

  await expect(page).toHaveURL(/[?&]q=WebAssembly/);
  await expect(page.getByText("「WebAssembly」")).toBeVisible();
  await expect(page.getByRole("link", { name: /山田 花子/ })).toBeHidden();
});

test("URLで直接開いた人物の詳細で戻ると、アプリの外ではなく人物の一覧に行く", async ({ page }) => {
  await open(page, "/");
  await page.getByRole("link", { name: /山田 花子/ }).click();
  await expect(page).toHaveURL(/\/contacts\/\d+$/);
  const detailUrl = page.url();

  await page.goto("about:blank");
  await open(page, detailUrl);
  await page.getByRole("link", { name: "戻る" }).click();

  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("searchbox", { name: "検索キーワード" })).toBeVisible();
});

test("人物の編集で戻ると詳細に、保存したあとの詳細で戻ると編集ではなく一覧に行く", async ({
  page,
}) => {
  await open(page, "/");
  await page.getByRole("link", { name: /山田 花子/ }).click();
  await page.getByRole("link", { name: "編集する" }).click();
  await expect(page.getByRole("heading", { name: "山田 花子 を編集" })).toBeVisible();

  await page.getByRole("link", { name: "戻る" }).click();
  await expect(page).toHaveURL(/\/contacts\/\d+$/);
  await expect(page.getByRole("heading", { name: "山田 花子" })).toBeVisible();

  await page.getByRole("link", { name: "編集する" }).click();
  await page.getByRole("button", { name: "保存する" }).click();
  await expect(page).toHaveURL(/\/contacts\/\d+$/);
  await page.getByRole("link", { name: "戻る" }).click();

  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("searchbox", { name: "検索キーワード" })).toBeVisible();
});

test("人物を追加する画面で戻ると人物の一覧に行く", async ({ page }) => {
  await open(page, "/contacts/new");
  await page.getByRole("link", { name: "戻る" }).click();
  await expect(page).toHaveURL(/\/$/);
});

test("イベントの詳細で戻るとイベントの一覧に行く", async ({ page }) => {
  await open(page, "/events");
  await page.getByRole("link", { name: /Rust Meetup #42/ }).click();
  await expect(page.getByRole("heading", { name: "Rust Meetup #42" })).toBeVisible();
  await page.getByRole("link", { name: "戻る" }).click();

  await expect(page).toHaveURL(/\/events$/);
});

test("戻るボタンの矢印と文字は縦の中心が揃い、ヘッダーにアプリ名は出ない", async ({ page }) => {
  await open(page, "/contacts/new");
  const backLink = page.getByRole("link", { name: "戻る" });
  const icon = await backLink.locator("svg").boundingBox();
  const label = await backLink.getByText("戻る").boundingBox();
  if (!icon || !label) throw new Error("戻るボタンの矢印か文字が表示されていない");

  expect(Math.abs(icon.y + icon.height / 2 - (label.y + label.height / 2))).toBeLessThanOrEqual(1);
  await expect(page.locator("header").getByText("名刺管理")).toBeHidden();
});
