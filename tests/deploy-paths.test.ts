import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { matchesGlob } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { parse } from "yaml";

type Trigger = { types?: string[]; paths?: string[]; "paths-ignore"?: string[] };
type Workflow = { on: Record<string, Trigger | null> };

function workflow(file: string): Workflow {
  return parse(readFileSync(`.github/workflows/${file}`, "utf8")) as Workflow;
}

const previewIgnore = workflow("preview.yml").on.pull_request?.["paths-ignore"] ?? [];
const productionIgnore = workflow("void-deploy.yml").on.push?.["paths-ignore"] ?? [];

function skipsDeploy(file: string): boolean {
  return previewIgnore.some((pattern) => matchesGlob(file, pattern));
}

function skipsProductionDeploy(file: string): boolean {
  return productionIgnore.some((pattern) => matchesGlob(file, pattern));
}

const trackedFiles = execFileSync("git", ["ls-files"], { encoding: "utf8" })
  .split("\n")
  .filter(Boolean);

const APP_DIRECTORIES = ["src/", "pages/", "routes/", "middleware/", "crons/", "db/", "scripts/"];

const PRODUCTION_BUILD_AND_DEPLOY_FILES = [
  "env.ts",
  "void.config.ts",
  "void.lock.json",
  "vite.config.ts",
  "tsconfig.json",
  "package.json",
  "pnpm-lock.yaml",
  "pnpm-workspace.yaml",
  ".node-version",
  ".github/workflows/void-deploy.yml",
  ".github/workflows/ci.yml",
];

const PREVIEW_BUILD_AND_DEPLOY_FILES = [
  ...PRODUCTION_BUILD_AND_DEPLOY_FILES,
  ".github/workflows/preview.yml",
];

const TEST_FILE = /\.test\.tsx?$/;

const ONLY_PREVIEW_OR_TESTS_FILES = [
  ".github/workflows/preview.yml",
  ".github/workflows/preview-cleanup.yml",
  "tests/deploy-paths.test.ts",
  "src/features/contacts/tags.test.ts",
  "src/features/contacts/ContactList/ContactList.test.tsx",
  "e2e/contacts.e2e.ts",
  "e2e/global-setup.ts",
  "playwright.config.ts",
  "lint/plugin.ts",
];

describe("アプリの動作に影響しない変更ではデプロイを省く", () => {
  it("本番は、PRのプレビューがデプロイを省くパスをすべて省く", () => {
    expect(previewIgnore.length).toBeGreaterThan(0);
    expect(productionIgnore).toEqual(expect.arrayContaining(previewIgnore));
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
    ".github/workflows/demo.yml",
    "demo/server.ts",
  ])("%s だけの変更ではデプロイしない", (file) => {
    expect(skipsDeploy(file)).toBe(true);
    expect(skipsProductionDeploy(file)).toBe(true);
  });

  it.each(ONLY_PREVIEW_OR_TESTS_FILES)(
    "プレビューの仕組み・テスト・lint だけの %s の変更では本番にデプロイしない",
    (file) => {
      expect(skipsProductionDeploy(file)).toBe(true);
    },
  );

  it("tests/ と e2e/ のファイルと、アプリの隣に置いたテストは、すべて本番のデプロイを省く", () => {
    const testFiles = trackedFiles.filter(
      (file) => file.startsWith("tests/") || file.startsWith("e2e/") || TEST_FILE.test(file),
    );
    expect(testFiles.length).toBeGreaterThan(0);
    expect(testFiles.filter((file) => !skipsProductionDeploy(file))).toEqual([]);
  });

  it("アプリのコード・マイグレーション・デプロイ用スクリプトの変更では、プレビューも本番もデプロイする", () => {
    const appFiles = trackedFiles.filter(
      (file) =>
        APP_DIRECTORIES.some((directory) => file.startsWith(directory)) && !TEST_FILE.test(file),
    );
    expect(appFiles.length).toBeGreaterThan(0);
    expect(appFiles.filter(skipsDeploy)).toEqual([]);
    expect(appFiles.filter(skipsProductionDeploy)).toEqual([]);
  });

  it.each(PREVIEW_BUILD_AND_DEPLOY_FILES)(
    "プレビューのビルドとデプロイが読む %s の変更ではプレビューをデプロイする",
    (file) => {
      expect(skipsDeploy(file)).toBe(false);
    },
  );

  it.each(PRODUCTION_BUILD_AND_DEPLOY_FILES)(
    "本番のビルドとデプロイが読む %s の変更では本番にデプロイする",
    (file) => {
      expect(skipsProductionDeploy(file)).toBe(false);
    },
  );

  it("必須チェックのCIはパスで絞らず、ドキュメントだけのPRもマージできるようにする", () => {
    const ci = workflow("ci.yml").on;
    expect(ci.pull_request?.paths).toBeUndefined();
    expect(ci.pull_request?.["paths-ignore"]).toBeUndefined();
    expect(workflow("pull-request-title.yml").on.pull_request?.["paths-ignore"]).toBeUndefined();
  });
});

describe("PRを閉じたときの片付けは、変更したパスにかかわらず実行する", () => {
  const preview = workflow("preview.yml").on.pull_request;
  const cleanup = workflow("preview-cleanup.yml").on.pull_request;

  it("片付けのワークフローはPRを閉じたときに起動し、パスで絞らない", () => {
    expect(cleanup?.types).toEqual(["closed"]);
    expect(cleanup?.paths).toBeUndefined();
    expect(cleanup?.["paths-ignore"]).toBeUndefined();
  });

  it("パスで絞るプレビューのワークフローは、PRを閉じたときには起動しない", () => {
    expect(preview?.types).not.toContain("closed");
  });

  it("どのワークフローも、パスで絞ったままPRを閉じたときに起動しない", () => {
    const files = readdirSync(".github/workflows").filter((file) => file.endsWith(".yml"));
    const filteredOnClose = files.filter((file) => {
      const trigger = workflow(file).on.pull_request;
      const filtered = trigger?.paths !== undefined || trigger?.["paths-ignore"] !== undefined;
      return filtered && (trigger?.types ?? []).includes("closed");
    });
    expect(filteredOnClose).toEqual([]);
  });
});
