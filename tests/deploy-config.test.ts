import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { parse } from "yaml";
import { cardManagerConfig } from "../void.config";

const deployEnv = {
  CLOUDFLARE_ACCOUNT_ID: "0123456789abcdef0123456789abcdef",
  CLOUDFLARE_WORKER_NAME: "card-manager",
  CLOUDFLARE_D1_DATABASE_ID: "00000000-0000-4000-8000-000000000000",
  CLOUDFLARE_KV_NAMESPACE_ID: "fedcba9876543210fedcba9876543210",
  CLOUDFLARE_R2_BUCKET_NAME: "example-card-images",
  CLOUDFLARE_CUSTOM_DOMAIN: "cards.example.com",
  ACCESS_TEAM_DOMAIN: "https://example-team.cloudflareaccess.com",
  ACCESS_AUD: "production-aud,preview-aud",
};
const cloudflare = cardManagerConfig(deployEnv).cloudflare ?? {};
const local = cardManagerConfig({});
const previewWorkflow = parse(readFileSync(".github/workflows/preview.yml", "utf8")) as {
  concurrency: { group: string };
  env: Record<string, string>;
  jobs: { deploy: Job };
};
const cleanupWorkflow = parse(readFileSync(".github/workflows/preview-cleanup.yml", "utf8")) as {
  on: { workflow_dispatch?: { inputs: Record<string, { type: string; required: boolean }> } };
  concurrency: { group: string };
  env: Record<string, string>;
  jobs: { cleanup: Job & { if: string } };
};

type Step = {
  name?: string;
  id?: string;
  if?: string;
  run?: string;
  uses?: string;
  with?: Record<string, string>;
  env?: Record<string, string>;
};
type Job = { env?: Record<string, string>; steps: Step[] };

function workflowJobs(file: string): Record<string, Job> {
  return (parse(readFileSync(`.github/workflows/${file}`, "utf8")) as { jobs: Record<string, Job> })
    .jobs;
}

function workflowSteps(file: string, job: string): Step[] {
  return workflowJobs(file)[job]?.steps ?? [];
}

function runsAfter(steps: Step[], command: string, check: string): boolean {
  const commandIndex = steps.findIndex((step) => step.run?.includes(command));
  const checkIndex = steps.findIndex((step) => step.run?.includes(check));
  return commandIndex !== -1 && checkIndex > commandIndex;
}

const LOCK_CHECK = "node scripts/check-void-lock.ts";

describe("Cloudflareへのデプロイ設定", () => {
  it("独自ドメインがあれば、Accessで保護していないworkers.devからは公開しない", () => {
    expect(cloudflare.workers_dev).toBe(false);
  });

  it("独自ドメインが無ければ、workers.devで公開する", () => {
    const { CLOUDFLARE_CUSTOM_DOMAIN: _, ...withoutDomain } = deployEnv;
    const config = cardManagerConfig(withoutDomain).cloudflare;
    expect(config?.workers_dev).toBe(true);
    expect(config).not.toHaveProperty("routes");
  });

  it("workers_devを無効にしてもPRのプレビューURLは有効のままにする", () => {
    expect(cloudflare.preview_urls).toBe(true);
  });

  it("ダッシュボードで追加したカスタムドメインを、デプロイ時のルート同期で外さない", () => {
    expect(cloudflare.routes).toContainEqual({ pattern: "cards.example.com", custom_domain: true });
  });

  it("デプロイ先のアカウントとWorker名を環境変数から受け取り、R2使用量の確認にも同じアカウントを渡す", () => {
    expect(cloudflare.account_id).toBe(deployEnv.CLOUDFLARE_ACCOUNT_ID);
    expect(cloudflare.name).toBe(deployEnv.CLOUDFLARE_WORKER_NAME);
    expect(cardManagerConfig(deployEnv).worker?.vars?.CLOUDFLARE_ACCOUNT_ID).toBe(
      deployEnv.CLOUDFLARE_ACCOUNT_ID,
    );
  });

  it("環境変数が無い手元のビルドでは、アカウントと独自ドメインを持たず、IDはvoidが手元用とみなす値にする", () => {
    expect(local.cloudflare).not.toHaveProperty("account_id");
    expect(local.cloudflare).not.toHaveProperty("routes");
    expect(local.cloudflare?.name).toBe("local");
    expect(local.cloudflare?.d1_databases?.[0]?.database_id).toBe("local");
    expect(local.cloudflare?.kv_namespaces?.[0]?.id).toBe("local");
    expect(local.cloudflare?.r2_buckets?.[0]?.bucket_name).toBe("default");
    expect(local.worker?.vars).not.toHaveProperty("CLOUDFLARE_ACCOUNT_ID");
  });

  it("Accessのチームドメインと、カンマ区切りのAUDを環境変数から受け取り、Workerに渡す", () => {
    expect(cardManagerConfig(deployEnv).worker?.vars).toEqual(
      expect.objectContaining({
        ACCESS_TEAM_DOMAIN: deployEnv.ACCESS_TEAM_DOMAIN,
        ACCESS_AUD: deployEnv.ACCESS_AUD,
      }),
    );
  });

  it("環境変数が無い手元のビルドでは、Accessの設定をWorkerに渡さない", () => {
    expect(local.worker?.vars).not.toHaveProperty("ACCESS_TEAM_DOMAIN");
    expect(local.worker?.vars).not.toHaveProperty("ACCESS_AUD");
  });

  it.each([["void-deploy.yml"], ["preview.yml"]])(
    "%s は、AccessのチームドメインとAUDのSecretが無ければ最初のステップで止める",
    (file) => {
      const job = workflowJobs(file).deploy;
      expect(job?.env).toEqual(
        expect.objectContaining({
          ACCESS_TEAM_DOMAIN: "${{ secrets.ACCESS_TEAM_DOMAIN }}",
          ACCESS_AUD: "${{ secrets.ACCESS_AUD }}",
        }),
      );
      const [guard] = job?.steps ?? [];
      expect(guard?.run).toContain("ACCESS_TEAM_DOMAIN");
      expect(guard?.run).toContain("ACCESS_AUD");
    },
  );

  it("プレビューは、Better Authの秘密鍵をデプロイごとに作ってPreviewに渡す", () => {
    const deploy = previewWorkflow.jobs.deploy.steps.find((step) =>
      step.run?.includes("cf previews deploy"),
    );
    expect(deploy?.run).toContain("BETTER_AUTH_SECRET=");
    expect(deploy?.run).toMatch(/cf previews deploy .*--secrets-file "\$secrets"/u);
  });

  it("void.config.ts・void.lock.json・ワークフローに、アカウントIDやリソースIDを直接書かない", () => {
    const files = [
      "void.config.ts",
      "void.lock.json",
      ...readdirSync(".github/workflows").map((file) => `.github/workflows/${file}`),
    ];
    const id = /\b[0-9a-f]{32}\b|\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/u;
    for (const file of files) {
      expect({ file, id: readFileSync(file, "utf8").match(id)?.[0] }).toEqual({
        file,
        id: undefined,
      });
    }
  });

  it("本番・プレビュー・後片付け・トークン更新は、同じSecretのCloudflareアカウントとWorker名を使う", () => {
    const jobs = [
      workflowJobs("void-deploy.yml").deploy,
      workflowJobs("preview.yml").deploy,
      workflowJobs("preview-cleanup.yml").cleanup,
      ...Object.values(workflowJobs("refresh-service-token.yml")),
    ];
    for (const job of jobs) {
      expect(job?.env?.CLOUDFLARE_ACCOUNT_ID).toBe("${{ secrets.CLOUDFLARE_ACCOUNT_ID }}");
    }
    for (const job of jobs.slice(0, 3)) {
      expect(job?.env?.CLOUDFLARE_WORKER_NAME).toBe("${{ secrets.CLOUDFLARE_WORKER_NAME }}");
    }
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

  it("本番のKVはタイトルで探さず、環境変数で渡したIDで解決する", () => {
    expect(cloudflare.kv_namespaces).toContainEqual({
      binding: "KV",
      id: deployEnv.CLOUDFLARE_KV_NAMESPACE_ID,
    });
  });

  it("本番のD1も名前で探さず、環境変数で渡したIDで解決する", () => {
    expect(cloudflare.d1_databases).toContainEqual(
      expect.objectContaining({ binding: "DB", database_id: deployEnv.CLOUDFLARE_D1_DATABASE_ID }),
    );
  });

  it("本番deployは、IDを渡すSecretが足りなければ最初のステップで止め、void にリソースを作らせない", () => {
    const [guard] = workflowSteps("void-deploy.yml", "deploy");
    for (const name of [
      "CLOUDFLARE_API_TOKEN",
      "CF_ACCESS_CLIENT_ID",
      "CF_ACCESS_CLIENT_SECRET",
      "CLOUDFLARE_ACCOUNT_ID",
      "CLOUDFLARE_WORKER_NAME",
      "CLOUDFLARE_D1_DATABASE_ID",
      "CLOUDFLARE_KV_NAMESPACE_ID",
      "CLOUDFLARE_R2_BUCKET_NAME",
    ]) {
      expect(guard?.run).toContain(name);
    }
  });

  it.each([
    ["void-deploy.yml", "deploy"],
    ["preview.yml", "deploy"],
    ["preview-cleanup.yml", "cleanup"],
    ["refresh-service-token.yml", "refresh"],
    ["refresh-service-token.yml", "check-deploy-token"],
  ])("%s の %s は、使う Secret をすべて最初のステップで確かめる", (file, jobName) => {
    const job = workflowJobs(file)[jobName];
    const optional = new Set(["CLOUDFLARE_CUSTOM_DOMAIN"]);
    const referenced = [job?.env ?? {}, ...(job?.steps ?? []).map((step) => step.env ?? {})]
      .flatMap((env) => Object.values(env))
      .flatMap((value) => [...value.matchAll(/secrets\.(\w+)/gu)].map((match) => match[1] ?? ""))
      .filter((name) => !optional.has(name));
    const [guard] = job?.steps ?? [];
    for (const name of new Set(referenced)) {
      expect({ name, checked: guard?.run?.includes(name) }).toEqual({ name, checked: true });
    }
  });

  it.each([
    { label: "すべてそろっていれば先へ進む", env: { A: "a", B: "b" }, status: 0 },
    { label: "足りなければ、足りない名前を示して失敗する", env: { A: "a" }, status: 1 },
  ])("Secretの確認は、$label", ({ env, status }) => {
    const [guard] = workflowSteps("void-deploy.yml", "deploy");
    const script = (guard?.run ?? "exit 99").replace(/for name in [^;]+;/u, "for name in A B;");
    const result = spawnSync("bash", ["-e", "-c", script], {
      env: { PATH: process.env.PATH, ...env },
      encoding: "utf8",
    });
    expect(result.status).toBe(status);
    if (status === 1) expect(result.stdout).toContain(" B");
  });

  it("本番deployの後にvoid.lock.jsonの差分を検査し、記録されていないリソースに気づけるようにする", () => {
    expect(runsAfter(workflowSteps("void-deploy.yml", "deploy"), "void deploy", LOCK_CHECK)).toBe(
      true,
    );
  });

  it("PRのビルドの後にvoid.lock.jsonの差分を検査し、void.config.tsと食い違ったままマージさせない", () => {
    expect(runsAfter(workflowSteps("ci.yml", "check"), "vp build", LOCK_CHECK)).toBe(true);
  });

  it("PRのプレビューはWorkers Previewsで作り、PR番号の名前で更新・削除する", () => {
    const deploy = previewWorkflow.jobs.deploy.steps.map((step) => step.run ?? "").join("\n");
    const cleanup = cleanupWorkflow.jobs.cleanup.steps.map((step) => step.run ?? "").join("\n");
    expect(previewWorkflow.env.PREVIEW_NAME).toBe("pr-${{ github.event.pull_request.number }}");
    expect(cleanupWorkflow.env.PREVIEW_NAME).toBe(
      "pr-${{ github.event.pull_request.number || inputs.pr_number }}",
    );
    expect(deploy).toContain('cf previews deploy --prebuilt --preview-name "$PREVIEW_NAME"');
    expect(deploy).not.toContain("versions upload");
    expect(cleanup).toContain(
      'cf previews delete "$PREVIEW_NAME" --worker "$CLOUDFLARE_WORKER_NAME" --force',
    );
  });

  it("PRを閉じたときはビルドしないので、Previewを消すWorker名は本番と同じSecretから渡す", () => {
    expect(cleanupWorkflow.jobs.cleanup.env?.CLOUDFLARE_WORKER_NAME).toBe(
      "${{ secrets.CLOUDFLARE_WORKER_NAME }}",
    );
    const cleanup = cleanupWorkflow.jobs.cleanup.steps.map((step) => step.run ?? "").join("\n");
    expect(cleanup).toContain('--worker "$CLOUDFLARE_WORKER_NAME"');
  });

  it.each([
    { output: "[10025] Preview not found.", status: 1, expected: 0 },
    { output: "[10000] Authentication error", status: 1, expected: 1 },
    { output: "Deleted Preview pr-1", status: 0, expected: 0 },
  ])(
    "Previewの削除が「$output」で終わったとき、片付けのステップは $expected で終わる",
    ({ output, status, expected }) => {
      const deletePreview = cleanupWorkflow.jobs.cleanup.steps.find((s) =>
        s.run?.includes("cf previews delete"),
      );
      const bin = mkdtempSync(join(tmpdir(), "fake-vp-"));
      writeFileSync(join(bin, "vp"), `#!/bin/sh\necho "${output}" >&2\nexit ${status}\n`, {
        mode: 0o755,
      });
      const result = spawnSync("bash", ["-e", "-c", deletePreview?.run ?? "exit 99"], {
        env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, PREVIEW_NAME: "pr-1" },
        encoding: "utf8",
      });
      expect(result.status).toBe(expected);
      expect(result.stdout).toContain(output);
    },
  );

  it("PRのデプロイが走っている間に片付けを始めず、同じPRのデプロイと片付けを順に実行する", () => {
    expect(previewWorkflow.concurrency.group).toBe(
      "preview-${{ github.event.pull_request.number }}",
    );
    expect(cleanupWorkflow.concurrency.group).toBe(
      "preview-${{ github.event.pull_request.number || inputs.pr_number }}",
    );
  });

  it("Previewの削除に失敗しても、PR用のD1・KV・R2の削除は続けて実行する", () => {
    const steps = cleanupWorkflow.jobs.cleanup.steps;
    const deletePreview = steps.find((s) => s.run?.includes("cf previews delete"));
    const later = steps.filter(
      (s) =>
        s.run?.includes("cf d1 delete") ||
        s.run?.includes("kv namespaces delete") ||
        s.run?.includes("r2 buckets delete"),
    );
    expect(later).toHaveLength(3);
    for (const step of later) {
      expect(step.if).toContain("!cancelled()");
      expect(step.if).toContain(`steps.${deletePreview?.id}.outcome != 'skipped'`);
    }
  });

  it("PRを閉じたときの片付けは、マージrefが無くても残っているベースブランチのコードで実行し、手動実行では選んだブランチのコードを使う", () => {
    const checkout = cleanupWorkflow.jobs.cleanup.steps.find((step) =>
      step.uses?.startsWith("actions/checkout@"),
    );
    expect(checkout?.with?.ref).toBe(
      "${{ github.event_name == 'pull_request' && github.event.pull_request.base.ref || '' }}",
    );
  });

  it("後片付けに失敗したPRのリソースを、PR番号を指定して手で消せる", () => {
    expect(cleanupWorkflow.on.workflow_dispatch?.inputs.pr_number).toMatchObject({
      type: "number",
      required: true,
    });
    expect(cleanupWorkflow.jobs.cleanup.if).toContain("github.event_name == 'workflow_dispatch'");
    expect(cleanupWorkflow.env.PREVIEW_DB).toBe(
      "card-manager-pr-${{ github.event.pull_request.number || inputs.pr_number }}",
    );
    expect(cleanupWorkflow.env.PREVIEW_KV).toBe(cleanupWorkflow.env.PREVIEW_DB);
    expect(cleanupWorkflow.env.PREVIEW_BUCKET).toBe(cleanupWorkflow.env.PREVIEW_DB);
  });

  it("R2のバケットは空でないと消せないので、PR用のD1が残っているうちに名刺画像を消してからバケットを消す", () => {
    const steps = cleanupWorkflow.jobs.cleanup.steps;
    expect(runsAfter(steps, "r2 buckets delete", "cf d1 delete")).toBe(true);
    const bucketStep = steps.find((s) => s.run?.includes("r2 buckets delete"))?.run ?? "";
    expect(bucketStep.indexOf("r2 objects bulk-delete")).toBeLessThan(
      bucketStep.indexOf("r2 buckets delete"),
    );
    expect(bucketStep).toContain("FROM contact_card_images");
  });

  it("本番の名刺画像は、バインディング名STORAGEで、環境変数で渡した名前のR2バケットに置く", () => {
    expect(cloudflare.r2_buckets).toEqual([
      { binding: "STORAGE", bucket_name: deployEnv.CLOUDFLARE_R2_BUCKET_NAME },
    ]);
  });

  it("void deployは設定に書いたR2バケットを作らないので、本番deployの前に同じ名前のバケットを用意する", () => {
    const job = workflowJobs("void-deploy.yml").deploy;
    const steps = job?.steps ?? [];
    const ensure = steps.find((s) => s.run?.includes("r2 buckets create"));
    expect(job?.env?.CLOUDFLARE_R2_BUCKET_NAME).toBe("${{ secrets.CLOUDFLARE_R2_BUCKET_NAME }}");
    expect(ensure?.run).toContain('r2 buckets create --name "$CLOUDFLARE_R2_BUCKET_NAME"');
    expect(runsAfter(steps, "r2 buckets create", "void deploy")).toBe(true);
  });

  it("本番deployの直前に同じ環境変数でビルドしたlockと、deploy後のlockを比べる", () => {
    const steps = workflowSteps("void-deploy.yml", "deploy");
    const before = "$RUNNER_TEMP/void.lock.before-deploy.json";
    const build = steps.find((s) => s.run?.includes("vp build"))?.run ?? "";
    expect(build.indexOf("vp build")).toBeLessThan(build.indexOf(`cp void.lock.json "${before}"`));
    expect(runsAfter(steps, `cp void.lock.json "${before}"`, "void deploy")).toBe(true);
    expect(steps.find((s) => s.run?.startsWith(LOCK_CHECK))?.run).toBe(
      `${LOCK_CHECK} --built-before-deploy "${before}"`,
    );
  });

  it("手で後片付けを実行しても、開いているPRのリソースは消さない", () => {
    const guard = cleanupWorkflow.jobs.cleanup.steps.find((s) => s.if !== undefined);
    expect(guard?.if).toBe("github.event_name == 'workflow_dispatch'");
    expect(guard?.run).toContain('[ "$state" = "OPEN" ]');
    expect(guard?.run).toContain("exit 1");
  });

  it("PRのプレビューは、PR用のD1にマイグレーションを当て、ビルドしたWorkerをPR用のリソースに向けてからデプロイする", () => {
    const steps = previewWorkflow.jobs.deploy.steps;
    const migrate = 'cf d1 migrations apply "$PREVIEW_DB_ID"';
    expect(runsAfter(steps, "vp build", "node scripts/preview-build-output.ts")).toBe(true);
    expect(runsAfter(steps, "node scripts/preview-build-output.ts", migrate)).toBe(true);
    expect(runsAfter(steps, migrate, "cf previews deploy")).toBe(true);
  });

  it("cfはPreview用のビルドだけをPreviewに出せるので、プレビューのビルドにだけ印を付ける", () => {
    const build = previewWorkflow.jobs.deploy.steps.find((s) => s.run === "vp build");
    expect(build?.env?.CLOUDFLARE_PREVIEW_BUILD).toBe("true");
    expect(readFileSync(".github/workflows/void-deploy.yml", "utf8")).not.toContain(
      "CLOUDFLARE_PREVIEW_BUILD",
    );
  });

  it.each([
    { worker: {}, expected: 0 },
    { worker: { previews_base_config: { env: {} } }, expected: 0 },
    {
      worker: { previews_base_config: { env: { EXTRA: { type: "kv_namespace" } } } },
      expected: 1,
    },
  ])(
    "ダッシュボードのPreview共通設定が $worker のとき、プレビューの確認は $expected で終わる",
    ({ worker, expected }) => {
      const check = previewWorkflow.jobs.deploy.steps.find((s) =>
        s.run?.includes("previews_base_config"),
      );
      const bin = mkdtempSync(join(tmpdir(), "fake-vp-"));
      writeFileSync(join(bin, "vp"), `#!/bin/sh\necho '${JSON.stringify(worker)}'\n`, {
        mode: 0o755,
      });
      const result = spawnSync("bash", ["-e", "-c", check?.run ?? "exit 99"], {
        env: { ...process.env, PATH: `${bin}:${process.env.PATH}` },
        encoding: "utf8",
      });
      expect(result.status).toBe(expected);
      if (expected === 1) expect(result.stdout).toContain("EXTRA");
    },
  );
});
