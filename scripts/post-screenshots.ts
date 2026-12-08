import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { MANIFEST_FILE, PHONE_VIEWPORT, SCREENSHOT_DIR, type Screenshot } from "./screenshot.ts";

export const SCREENSHOT_COMMENT_MARKER = "<!-- card-manager:screenshots -->";

export type IssueComment = { id: number; body: string; user: { login: string } };

export function screenshotCommentBody(commit: string, screenshots: readonly Screenshot[]): string {
  return [
    SCREENSHOT_COMMENT_MARKER,
    `## スクリーンショット (${PHONE_VIEWPORT.width}px, ${commit.slice(0, 7)})`,
    "",
    "`db/seed.ts` のデータを入れたローカルの dev サーバーで撮影",
    "",
    ...screenshots.flatMap(({ page, file }) => [
      `### \`${page}\``,
      "",
      `![${page}](./${file})`,
      "",
    ]),
  ].join("\n");
}

export function previousScreenshotComments(
  comments: readonly IssueComment[],
  login: string,
): number[] {
  return comments
    .filter(({ user, body }) => user.login === login && body.startsWith(SCREENSHOT_COMMENT_MARKER))
    .map(({ id }) => id);
}

function gh(args: string[], options: { cwd?: string; input?: string } = {}): string {
  return execFileSync("gh", args, { encoding: "utf8", ...options }).trim();
}

function main(): void {
  const pullRequest = process.argv[2];
  if (!pullRequest || !/^\d+$/.test(pullRequest)) {
    throw new Error("PR の番号を引数で渡してください (例: vp run screenshot:post 20)");
  }
  const outputDir = join(process.cwd(), SCREENSHOT_DIR);
  const screenshots = JSON.parse(
    readFileSync(join(outputDir, MANIFEST_FILE), "utf8"),
  ) as Screenshot[];

  const login = gh(["api", "user", "--jq", ".login"]);
  const comments = JSON.parse(
    gh(["api", "--paginate", "--slurp", `repos/{owner}/{repo}/issues/${pullRequest}/comments`]),
  ) as IssueComment[][];
  for (const id of previousScreenshotComments(comments.flat(), login)) {
    gh(["api", "--method", "DELETE", `repos/{owner}/{repo}/issues/comments/${id}`]);
  }

  const commit = gh(["pr", "view", pullRequest, "--json", "headRefOid", "--jq", ".headRefOid"]);
  console.log(
    gh(
      [
        "pr",
        "comment",
        pullRequest,
        "--body-file",
        "-",
        ...screenshots.flatMap(({ page, file }) => ["--attach", `./${file}#${page}`]),
      ],
      { cwd: outputDir, input: screenshotCommentBody(commit, screenshots) },
    ),
  );
}

if (import.meta.main) main();
