import { readFileSync } from "node:fs";
import { describe, expect, it } from "vite-plus/test";
import { parse } from "yaml";
import config from "../void.config";

const cloudflare = config.cloudflare ?? {};
const previewWorkflow = parse(readFileSync(".github/workflows/preview.yml", "utf8")) as {
  env: Record<string, string>;
};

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
});
