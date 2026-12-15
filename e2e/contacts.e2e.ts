import { expect, test } from "@playwright/test";
import { open } from "./app.ts";

test("手で入力した人物を登録すると、詳細と一覧に入力した内容が出る", async ({ page }) => {
  await open(page, "/contacts/new");
  await page.getByLabel("名前").fill("鈴木 一郎");
  await page.getByLabel("所属・肩書き").fill("E2E株式会社 QA");
  await page.getByLabel("タグ").fill("E2E");
  await page.getByLabel("特徴・メモ").fill("スモークテストで登録した人");
  await page.getByRole("button", { name: "登録する" }).click();

  await expect(page).toHaveURL(/\/contacts\/\d+$/);
  await expect(page.getByRole("heading", { name: "鈴木 一郎" })).toBeVisible();
  await expect(page.getByText("E2E株式会社 QA")).toBeVisible();
  await expect(page.getByText("スモークテストで登録した人")).toBeVisible();

  await page.getByRole("link", { name: "人物", exact: true }).click();
  await expect(page.getByRole("link", { name: /鈴木 一郎/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /鈴木 一郎/ })).toContainText("E2E株式会社 QA");
});

test("シードの人物が一覧に出て、キーワードで絞り込み、条件をクリアすると全員に戻る", async ({
  page,
}) => {
  await open(page, "/");
  const hanako = page.getByRole("link", { name: /山田 花子/ });
  const taro = page.getByRole("link", { name: /佐藤 太郎/ });
  await expect(hanako).toBeVisible();
  await expect(taro).toBeVisible();

  const keyword = page.getByRole("searchbox", { name: "検索キーワード" });
  await keyword.fill("WebAssembly");
  await page.getByRole("button", { name: "検索" }).click();

  await expect(page).toHaveURL(/[?&]q=WebAssembly/);
  await expect(page.getByText("「WebAssembly」")).toBeVisible();
  await expect(taro).toBeVisible();
  await expect(hanako).toBeHidden();

  await page.getByRole("button", { name: "条件をクリア" }).click();

  await expect(page).not.toHaveURL(/[?&]q=/);
  await expect(keyword).toHaveValue("");
  await expect(hanako).toBeVisible();
  await expect(taro).toBeVisible();
});

test("詳細から編集して保存すると、詳細・一覧・再読み込み後のどれにも変更が残る", async ({
  page,
}) => {
  await open(page, "/");
  await page.getByRole("link", { name: /山田 花子/ }).click();
  await expect(page.getByRole("heading", { name: "山田 花子" })).toBeVisible();
  await page.getByRole("link", { name: "編集する" }).click();

  const affiliation = page.getByLabel("所属・肩書き");
  await expect(affiliation).toHaveValue("Example株式会社 SRE");
  await affiliation.fill("Example株式会社 プラットフォーム");
  await expect(affiliation).toHaveValue("Example株式会社 プラットフォーム");
  await page.getByLabel("特徴・メモ").fill("編集後のメモ");
  await page.getByRole("button", { name: "保存する" }).click();

  await expect(page).toHaveURL(/\/contacts\/\d+$/);
  await expect(page.getByText("Example株式会社 プラットフォーム")).toBeVisible();
  await expect(page.getByText("編集後のメモ")).toBeVisible();
  await expect(page.getByText("Example株式会社 SRE")).toBeHidden();

  await page.reload({ waitUntil: "networkidle" });
  await expect(page.getByText("Example株式会社 プラットフォーム")).toBeVisible();
  await expect(page.getByText("編集後のメモ")).toBeVisible();

  await page.getByRole("link", { name: "人物", exact: true }).click();
  await expect(page.getByRole("link", { name: /山田 花子/ })).toContainText(
    "Example株式会社 プラットフォーム",
  );
});

test("詳細で確認を通して削除すると、一覧から消え、詳細のURLは見つからない扱いになる", async ({
  page,
}) => {
  await open(page, "/contacts/new");
  await page.getByLabel("名前").fill("削除 予定子");
  await page.getByRole("button", { name: "登録する" }).click();
  await expect(page.getByRole("heading", { name: "削除 予定子" })).toBeVisible();
  const detailUrl = new URL(page.url()).pathname;

  await page.getByRole("button", { name: "削除" }).click();
  await page.getByRole("button", { name: "本当に削除する" }).click();

  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("link", { name: /山田 花子/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /削除 予定子/ })).toBeHidden();

  await open(page, detailUrl);
  await expect(page.getByRole("heading", { name: "見つかりません" })).toBeVisible();
});
