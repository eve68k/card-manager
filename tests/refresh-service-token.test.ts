import { readFileSync } from "node:fs";
import { describe, expect, it } from "vite-plus/test";
import { parse } from "yaml";
import config from "../void.config";
import {
  durationMs,
  refreshedExpiryProblems,
  tokenWithClientId,
  type ServiceToken,
} from "../scripts/refresh-service-token";

type Step = { uses?: string; run?: string; env?: Record<string, string> };

const workflow = parse(readFileSync(".github/workflows/refresh-service-token.yml", "utf8")) as {
  on: { schedule?: { cron: string }[]; workflow_dispatch?: unknown };
  permissions: unknown;
  env: Record<string, string>;
  jobs: Record<string, { steps: Step[] }>;
};
const steps = Object.values(workflow.jobs).flatMap((job) => job.steps);

const HOUR_MS = 60 * 60 * 1000;
const refreshedAt = new Date("2026-12-07T03:17:00Z");

function token(overrides: Partial<ServiceToken> = {}): ServiceToken {
  return {
    id: "f174e90a-fafe-4643-bbbc-4a0ed4fc8415",
    name: "ci",
    client_id: "abc.access",
    duration: "730h",
    expires_at: new Date(refreshedAt.getTime() + 730 * HOUR_MS).toISOString(),
    ...overrides,
  };
}

describe("Service Tokenの定期refreshのワークフロー", () => {
  it("期限の1か月より十分短い週1回の間隔で定期実行する", () => {
    expect(workflow.on.schedule).toEqual([{ cron: expect.stringMatching(/^\d+ \d+ \* \* \d$/) }]);
  });

  it("期限を今すぐ確かめられるよう、手動でも実行できる", () => {
    expect(workflow.on).toHaveProperty("workflow_dispatch");
  });

  it("GITHUB_TOKENに権限を与えない", () => {
    expect(workflow.permissions).toEqual({});
  });

  it("デプロイと同じCloudflareアカウントのService Tokenを更新する", () => {
    expect(workflow.env.CLOUDFLARE_ACCOUNT_ID).toBe(config.cloudflare?.account_id);
  });

  it("refresh専用のAPIトークンを使い、デプロイ用のトークンとClient Secretは渡さない", () => {
    const secrets = steps.flatMap((step) =>
      Object.values(step.env ?? {}).flatMap((value) =>
        [...value.matchAll(/secrets\.(\w+)/gu)].map((match) => match[1]),
      ),
    );
    expect(secrets.sort()).toEqual([
      "CF_ACCESS_CLIENT_ID",
      "CLOUDFLARE_SERVICE_TOKEN_REFRESH_API_TOKEN",
    ]);
  });

  it("refreshのスクリプトを実行する", () => {
    expect(steps.map((step) => step.run)).toContain("node scripts/refresh-service-token.ts");
  });
});

describe("durationMs", () => {
  it("Cloudflareのduration表記をミリ秒にする", () => {
    expect(durationMs("730h")).toBe(730 * HOUR_MS);
    expect(durationMs("2h45m")).toBe(2.75 * HOUR_MS);
    expect(durationMs("300ms")).toBe(300);
  });

  it("無期限のTokenを区別する", () => {
    expect(durationMs("forever")).toBe("forever");
  });

  it("解釈できない表記にはundefinedを返す", () => {
    expect(durationMs("30d")).toBeUndefined();
    expect(durationMs("")).toBeUndefined();
    expect(durationMs("1h x")).toBeUndefined();
  });
});

describe("tokenWithClientId", () => {
  it("CIが使うClient IDのTokenを一覧から選ぶ", () => {
    const ci = token();
    expect(tokenWithClientId([token({ client_id: "other.access" }), ci], "abc.access")).toBe(ci);
  });

  it("一致するTokenがなければundefinedを返す", () => {
    expect(tokenWithClientId([token()], "missing.access")).toBeUndefined();
  });
});

describe("refreshedExpiryProblems", () => {
  it("期限がrefreshした時刻+durationまで延びていれば問題なしとする", () => {
    expect(refreshedExpiryProblems(token(), refreshedAt)).toEqual([]);
  });

  it("期限が延びていなければ失敗させる", () => {
    const stale = token({ expires_at: "2027-01-01T00:00:00Z" });
    expect(refreshedExpiryProblems(stale, refreshedAt)).toHaveLength(1);
  });

  it("durationが短く、週1回の実行が数回失敗すると切れる期限なら失敗させる", () => {
    const short = token({
      duration: "168h",
      expires_at: new Date(refreshedAt.getTime() + 168 * HOUR_MS).toISOString(),
    });
    expect(refreshedExpiryProblems(short, refreshedAt)).toHaveLength(1);
  });

  it("無期限や解釈できないdurationのTokenは失敗させる", () => {
    expect(refreshedExpiryProblems(token({ duration: "forever" }), refreshedAt)).toHaveLength(1);
    expect(refreshedExpiryProblems(token({ duration: "1 month" }), refreshedAt)).toHaveLength(1);
  });
});
