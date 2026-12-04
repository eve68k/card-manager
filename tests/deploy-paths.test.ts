import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { matchesGlob } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { parse } from "yaml";

type Trigger = { paths?: string[]; "paths-ignore"?: string[] };
type Workflow = { on: Record<string, Trigger | null> };

function workflow(file: string): Workflow {
  return parse(readFileSync(`.github/workflows/${file}`, "utf8")) as Workflow;
}

const previewIgnore = workflow("preview.yml").on.pull_request?.["paths-ignore"] ?? [];
const productionIgnore = workflow("void-deploy.yml").on.push?.["paths-ignore"] ?? [];

function skipsDeploy(file: string): boolean {
  return previewIgnore.some((pattern) => matchesGlob(file, pattern));
}

const trackedFiles = execFileSync("git", ["ls-files"], { encoding: "utf8" })
  .split("\n")
  .filter(Boolean);

const APP_DIRECTORIES = ["src/", "pages/", "routes/", "middleware/", "crons/", "db/", "scripts/"];

const BUILD_AND_DEPLOY_FILES = [
  "env.ts",
  "void.config.ts",
  "void.lock.json",
  "vite.config.ts",
  "tsconfig.json",
  "package.json",
  "pnpm-lock.yaml",
  "pnpm-workspace.yaml",
  "mise.toml",
  ".github/workflows/preview.yml",
  ".github/workflows/void-deploy.yml",
  ".github/workflows/ci.yml",
];

describe("アプリの動作に影響しない変更ではデプロイを省く", () => {
  it("PRのプレビューと本番で、デプロイを省くパスを同じにする", () => {
    expect(previewIgnore.length).toBeGreaterThan(0);
    expect(productionIgnore).toEqual(previewIgnore);
  });

  it.each([
    "README.md",
    "AGENTS.md",
    "CLAUDE.md",
    ".claude/skills/ship/SKILL.md",
    ".claude/settings.json",
    ".github/pull_request_template.md",
    ".github/ISSUE_TEMPLATE/bug.yml",
    ".github/workflows/pull-request-title.yml",
    ".github/workflows/refresh-service-token.yml",
  ])("%s だけの変更ではデプロイしない", (file) => {
    expect(skipsDeploy(file)).toBe(true);
  });

  it("アプリのコード・マイグレーション・デプロイ用スクリプトの変更ではデプロイする", () => {
    const appFiles = trackedFiles.filter((file) =>
      APP_DIRECTORIES.some((directory) => file.startsWith(directory)),
    );
    expect(appFiles.length).toBeGreaterThan(0);
    expect(appFiles.filter(skipsDeploy)).toEqual([]);
  });

  it.each(BUILD_AND_DEPLOY_FILES)("ビルドとデプロイが読む %s の変更ではデプロイする", (file) => {
    expect(skipsDeploy(file)).toBe(false);
  });

  it("必須チェックのCIはパスで絞らず、ドキュメントだけのPRもマージできるようにする", () => {
    const ci = workflow("ci.yml").on;
    expect(ci.pull_request?.paths).toBeUndefined();
    expect(ci.pull_request?.["paths-ignore"]).toBeUndefined();
    expect(workflow("pull-request-title.yml").on.pull_request?.["paths-ignore"]).toBeUndefined();
  });
});
