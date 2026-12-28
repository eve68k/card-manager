import { expect, test } from "@playwright/test";
import { SAMPLE_CARD_READING } from "../demo/sample-card-reading.ts";
import { open } from "./app.ts";

const CARD_PHOTO = Buffer.from(
  "/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/9oACAEBAAA/APn+v//Z",
  "base64",
);

test("最初から架空の人物と名刺の画像が入っている", async ({ page }) => {
  await open(page, "/");
  await page.getByRole("link", { name: /中村 さくら/ }).click();
  const cardImage = page.getByRole("img", { name: "中村 さくら の名刺" });
  await expect(cardImage).toBeVisible();
  await expect
    .poll(() => cardImage.evaluate((image: HTMLImageElement) => image.naturalWidth))
    .toBeGreaterThan(0);
});

test("名刺の写真を選ぶと見本の名前と所属が入り、登録した画像は再読み込みしても残る", async ({
  page,
}) => {
  await open(page, "/contacts/new");
  await page
    .getByLabel("名刺を撮って読み取る")
    .setInputFiles({ name: "card.jpg", mimeType: "image/jpeg", buffer: CARD_PHOTO });
  await expect(page.getByLabel("名前")).toHaveValue(SAMPLE_CARD_READING.name);
  await expect(page.getByLabel("所属・肩書き")).toHaveValue(SAMPLE_CARD_READING.affiliation);
  await page.getByRole("button", { name: "登録する" }).click();

  const cardImage = page.getByRole("img", { name: `${SAMPLE_CARD_READING.name} の名刺` });
  await expect(cardImage).toBeVisible();
  await page.reload({ waitUntil: "networkidle" });
  await expect
    .poll(() => cardImage.evaluate((image: HTMLImageElement) => image.naturalWidth))
    .toBeGreaterThan(0);
});

test("名前が空白だけだと、アプリと同じ検証のメッセージが出る", async ({ page }) => {
  await open(page, "/contacts/new");
  await page.getByLabel("名前").fill("  ");
  await page.getByRole("button", { name: "登録する" }).click();
  await expect(page.getByText("名前を入力してください").first()).toBeVisible();
});

test("最初の状態に戻すと、追加した人物が消えて最初の人物に戻る", async ({ page }) => {
  await open(page, "/contacts/new");
  await page.getByLabel("名前").fill("消える 人");
  await page.getByRole("button", { name: "登録する" }).click();
  await expect(page.getByRole("heading", { name: "消える 人" })).toBeVisible();

  await page.getByText("これはデモです").click();
  await page.getByRole("button", { name: "最初の状態に戻す" }).click();
  await expect(page.getByRole("link", { name: /山田 花子/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /消える 人/ })).toBeHidden();
});

test("リンクを新しいタブで開いても、GitHub Pagesのサブパスの中の画面が開く", async ({
  page,
  context,
}) => {
  await open(page, "/");
  const href = await page.getByRole("link", { name: /山田 花子/ }).getAttribute("href");
  const tab = await context.newPage();
  await tab.goto(new URL(href ?? "", page.url()).href);
  await expect(tab.getByRole("heading", { name: "山田 花子" })).toBeVisible();
});

test("一覧と登録の操作で、デモのサイト以外へは通信しない", async ({ page, baseURL }) => {
  const elsewhere: string[] = [];
  page.on("request", (request) => {
    const url = request.url();
    if (/^https?:/.test(url) && !url.startsWith(baseURL ?? "")) elsewhere.push(url);
  });
  await open(page, "/contacts/new");
  await page.getByLabel("名前").fill("通信 しない");
  await page.getByRole("button", { name: "登録する" }).click();
  await expect(page.getByRole("heading", { name: "通信 しない" })).toBeVisible();
  await page.getByRole("link", { name: "人物", exact: true }).click();
  await expect(page.getByRole("link", { name: /通信 しない/ })).toBeVisible();
  expect(elsewhere).toEqual([]);
});
