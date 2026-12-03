import { readFileSync } from "node:fs";
import { describe, expect, it } from "vite-plus/test";
import { parse } from "yaml";
import config from "../void.config";

const cloudflare = config.cloudflare ?? {};
const previewWorkflow = parse(readFileSync(".github/workflows/preview.yml", "utf8")) as {
  env: Record<string, string>;
  jobs: { deploy: { steps: Step[] }; cleanup: { steps: Step[] } };
};

type Step = { name?: string; run?: string };

function workflowSteps(file: string, job: string): Step[] {
  const workflow = parse(readFileSync(`.github/workflows/${file}`, "utf8")) as {
    jobs: Record<string, { steps: Step[] }>;
  };
  return workflow.jobs[job]?.steps ?? [];
}

function runsAfter(steps: Step[], command: string, check: string): boolean {
  const commandIndex = steps.findIndex((step) => step.run?.includes(command));
  const checkIndex = steps.findIndex((step) => step.run?.includes(check));
  return commandIndex !== -1 && checkIndex > commandIndex;
}

const LOCK_CHECK = "node scripts/check-void-lock.ts";

describe("Cloudflareへのデプロイ設定", () => {
  it("Accessで保護していないworkers.devからは公開しない", () => {
    expect(cloudflare.workers_dev).toBe(false);
  });

  it("workers_devを無効にしてもPRのプレビューURLは有効のままにする", () => {
    expect(cloudflare.preview_urls).toBe(true);
  });

  it("ダッシュボードで追加したカスタムドメインを、デプロイ時のルート同期で外さない", () => {
    expect(cloudflare.routes).toContainEqual({
      pattern: "card-man.cloud-ae.dev",
      custom_domain: true,
    });
  });

  it("本番とプレビューを同じCloudflareアカウントにデプロイする", () => {
    expect(cloudflare.account_id).toMatch(/^[0-9a-f]{32}$/);
    expect(previewWorkflow.env.CLOUDFLARE_ACCOUNT_ID).toBe(cloudflare.account_id);
  });

  it("例外・5xx・console.errorをWorkers Issuesでまとめて追えるようにする", () => {
    expect(cloudflare.observability?.issues?.enabled).toBe(true);
  });

  it("個人利用でリクエストが少ないので、ログとトレースは間引かずに全件残す", () => {
    expect(cloudflare.observability).toMatchObject({
      enabled: true,
      head_sampling_rate: 1,
      logs: { enabled: true, invocation_logs: true, head_sampling_rate: 1 },
      traces: { enabled: true, head_sampling_rate: 1 },
    });
  });

  it("ログとトレースに残るURLからクエリ文字列を除く", () => {
    expect(cloudflare.observability?.redact_query_string).toBe(true);
  });

  it("本番のKVはタイトルで探さず、固定したIDで解決する", () => {
    expect(cloudflare.kv_namespaces).toContainEqual({
      binding: "KV",
      id: expect.stringMatching(/^[0-9a-f]{32}$/),
    });
  });

  it("本番のD1もIDで固定し、どのIDに向くかをコードで読めるようにする", () => {
    expect(cloudflare.d1_databases).toContainEqual(
      expect.objectContaining({
        binding: "DB",
        database_id: expect.stringMatching(
          /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
        ),
      }),
    );
  });

  it("本番deployの後にvoid.lock.jsonの差分を検査し、記録されていないリソースに気づけるようにする", () => {
    expect(runsAfter(workflowSteps("void-deploy.yml", "deploy"), "void deploy", LOCK_CHECK)).toBe(
      true,
    );
  });

  it("PRのビルドの後にvoid.lock.jsonの差分を検査し、void.config.tsと食い違ったままマージさせない", () => {
    expect(runsAfter(workflowSteps("ci.yml", "check"), "pnpm build", LOCK_CHECK)).toBe(true);
  });

  it("PRのプレビューはWorkers Previewsで作り、PR番号の名前で更新・削除する", () => {
    const deploy = previewWorkflow.jobs.deploy.steps.map((step) => step.run ?? "").join("\n");
    const cleanup = previewWorkflow.jobs.cleanup.steps.map((step) => step.run ?? "").join("\n");
    expect(previewWorkflow.env.PREVIEW_NAME).toBe("pr-${{ github.event.pull_request.number }}");
    expect(deploy).toMatch(/wrangler preview\s+\\/);
    expect(deploy).toContain('--name "$PREVIEW_NAME"');
    expect(deploy).not.toContain("versions upload");
    expect(cleanup).toContain('wrangler preview delete --name "$PREVIEW_NAME" --skip-confirmation');
  });

  it("PRのプレビューは、ビルドしたwrangler.jsonをPR用のリソースに向けた設定でマイグレーションとデプロイをする", () => {
    const steps = previewWorkflow.jobs.deploy.steps;
    const config = "-c dist/ssr/wrangler.preview.json";
    expect(runsAfter(steps, "node scripts/preview-wrangler-config.ts", "d1 migrations apply")).toBe(
      true,
    );
    expect(runsAfter(steps, "d1 migrations apply", "wrangler preview")).toBe(true);
    for (const step of steps.filter((s) => s.run?.includes("wrangler preview"))) {
      expect(step.run).toContain(config);
    }
    expect(steps.find((s) => s.run?.includes("d1 migrations apply"))?.run).toContain(config);
  });
});
