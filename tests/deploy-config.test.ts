import { readFileSync } from "node:fs";
import { describe, expect, it } from "vite-plus/test";
import { parse } from "yaml";
import config from "../void.config";

const cloudflare = config.cloudflare ?? {};
const previewWorkflow = parse(readFileSync(".github/workflows/preview.yml", "utf8")) as {
  on: { workflow_dispatch?: { inputs: Record<string, { type: string; required: boolean }> } };
  env: Record<string, string>;
  jobs: { deploy: { steps: Step[] }; cleanup: { if: string; steps: Step[] } };
};

type Step = { name?: string; id?: string; if?: string; run?: string };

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
    expect(previewWorkflow.env.PREVIEW_NAME).toBe(
      "pr-${{ github.event.pull_request.number || inputs.pr_number }}",
    );
    expect(deploy).toMatch(/wrangler preview\s+\\/);
    expect(deploy).toContain('--name "$PREVIEW_NAME"');
    expect(deploy).not.toContain("versions upload");
    expect(cleanup).toContain(
      'wrangler preview delete --worker-name "$WORKER_NAME" --name "$PREVIEW_NAME" --skip-confirmation',
    );
  });

  it("PRを閉じたときはビルドしないので、Previewを消すWorker名は本番のWorker名をワークフローで渡す", () => {
    expect(previewWorkflow.env.WORKER_NAME).toBe(cloudflare.name);
  });

  it("Previewの削除に失敗しても、PR用のD1・KV・R2の削除は続けて実行する", () => {
    const steps = previewWorkflow.jobs.cleanup.steps;
    const deletePreview = steps.find((s) => s.run?.includes("wrangler preview delete"));
    const later = steps.filter(
      (s) =>
        s.run?.includes("d1 delete") ||
        s.run?.includes("kv namespace delete") ||
        s.run?.includes("r2 bucket delete"),
    );
    expect(later).toHaveLength(3);
    for (const step of later) {
      expect(step.if).toContain("!cancelled()");
      expect(step.if).toContain(`steps.${deletePreview?.id}.outcome != 'skipped'`);
    }
  });

  it("後片付けに失敗したPRのリソースを、PR番号を指定して手で消せる", () => {
    expect(previewWorkflow.on.workflow_dispatch?.inputs.pr_number).toMatchObject({
      type: "number",
      required: true,
    });
    expect(previewWorkflow.jobs.cleanup.if).toContain("github.event_name == 'workflow_dispatch'");
    expect(previewWorkflow.env.PREVIEW_DB).toBe(
      "card-manager-pr-${{ github.event.pull_request.number || inputs.pr_number }}",
    );
    expect(previewWorkflow.env.PREVIEW_KV).toBe(previewWorkflow.env.PREVIEW_DB);
    expect(previewWorkflow.env.PREVIEW_BUCKET).toBe(previewWorkflow.env.PREVIEW_DB);
  });

  it("R2のバケットは空でないと消せないので、PR用のD1が残っているうちに名刺画像を消してからバケットを消す", () => {
    const steps = previewWorkflow.jobs.cleanup.steps;
    expect(runsAfter(steps, "r2 bucket delete", "wrangler d1 delete")).toBe(true);
    const bucketStep = steps.find((s) => s.run?.includes("r2 bucket delete"))?.run ?? "";
    expect(bucketStep.indexOf("r2 object delete")).toBeLessThan(
      bucketStep.indexOf("r2 bucket delete"),
    );
    expect(bucketStep).toContain("FROM contact_card_images");
  });

  it("本番の名刺画像は、バインディング名STORAGEで名前を固定したR2バケットに置く", () => {
    expect(cloudflare.r2_buckets).toEqual([
      { binding: "STORAGE", bucket_name: "card-manager-card-images" },
    ]);
  });

  it("void deployは設定に書いたR2バケットを作らないので、本番deployの前に同じ名前のバケットを用意する", () => {
    const deploy = parse(readFileSync(".github/workflows/void-deploy.yml", "utf8")) as {
      jobs: { deploy: { steps: (Step & { env?: Record<string, string> })[] } };
    };
    const steps = deploy.jobs.deploy.steps;
    const ensure = steps.find((s) => s.run?.includes("r2 bucket create"));
    expect(ensure?.env?.BUCKET).toBe(cloudflare.r2_buckets?.[0]?.bucket_name);
    expect(ensure?.env?.CLOUDFLARE_ACCOUNT_ID).toBe(cloudflare.account_id);
    expect(runsAfter(steps, "r2 bucket create", "void deploy")).toBe(true);
  });

  it("手で後片付けを実行しても、開いているPRのリソースは消さない", () => {
    const [guard] = previewWorkflow.jobs.cleanup.steps;
    expect(guard?.if).toBe("github.event_name == 'workflow_dispatch'");
    expect(guard?.run).toContain('[ "$state" = "OPEN" ]');
    expect(guard?.run).toContain("exit 1");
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
