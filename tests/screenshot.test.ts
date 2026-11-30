import { describe, expect, it } from "vite-plus/test";
import {
  previousScreenshotComments,
  SCREENSHOT_COMMENT_MARKER,
  screenshotCommentBody,
} from "../scripts/post-screenshots.ts";
import { screenshotFileName, screenshotTargets } from "../scripts/screenshot.ts";

describe("screenshotFileName", () => {
  it("パスの区切りをハイフンにしたPNGのファイル名にする", () => {
    expect(screenshotFileName("/contacts/1")).toBe("contacts-1.png");
    expect(screenshotFileName("/events/")).toBe("events.png");
  });

  it("ルートはindex.pngにし、クエリは名前に含めない", () => {
    expect(screenshotFileName("/")).toBe("index.png");
    expect(screenshotFileName("/?q=山田")).toBe("index.png");
  });
});

describe("screenshotTargets", () => {
  it("パスが渡されなければ撮影を始めない", () => {
    expect(() => screenshotTargets([])).toThrow();
  });

  it("/から始まらないパスを拒否する", () => {
    expect(() => screenshotTargets(["events"])).toThrow();
  });

  it("同じファイル名になるパスを拒否する", () => {
    expect(() => screenshotTargets(["/", "/?q=a"])).toThrow();
  });
});

describe("スクリーンショットのコメント", () => {
  it("目印・コミット・ページごとの画像の参照を含む", () => {
    const body = screenshotCommentBody("0123456789abcdef", [
      { page: "/", file: "index.png" },
      { page: "/events", file: "events.png" },
    ]);
    expect(body.startsWith(SCREENSHOT_COMMENT_MARKER)).toBe(true);
    expect(body).toContain("0123456");
    expect(body).toContain("![/](./index.png)");
    expect(body).toContain("![/events](./events.png)");
  });

  it("置き換える対象は、自分が書いた目印付きのコメントだけにする", () => {
    const marked = `${SCREENSHOT_COMMENT_MARKER}\n画像`;
    const comments = [
      { id: 1, body: marked, user: { login: "agent" } },
      { id: 2, body: "レビューの指摘", user: { login: "agent" } },
      { id: 3, body: marked, user: { login: "someone-else" } },
      { id: 4, body: marked, user: { login: "agent" } },
    ];
    expect(previousScreenshotComments(comments, "agent")).toEqual([1, 4]);
  });
});
