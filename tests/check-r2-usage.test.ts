import { readFileSync } from "node:fs";
import { describe, expect, it } from "vite-plus/test";
import { parse } from "yaml";
import config from "../void.config";
import {
  billingPeriod,
  fetchR2Usage,
  storeSnapshot,
  thresholdsFromEnv,
  usageFromResponse,
  usageProblem,
  usageReport,
  usageSnapshot,
  type R2UsageResponse,
} from "../scripts/check-r2-usage";
import { DEFAULT_R2_USAGE_THRESHOLDS, R2_USAGE_KV_KEY, uploadsBlocked } from "../src/r2-usage";

type Step = { uses?: string; run?: string; env?: Record<string, string> };
const workflow = parse(readFileSync(".github/workflows/r2-usage.yml", "utf8")) as {
  on: { schedule: { cron: string }[] };
  jobs: Record<string, { steps: Step[] }>;
};
const steps = workflow.jobs["check-r2-usage"]!.steps;
const checkStep = steps.find((step) => step.run === "node scripts/check-r2-usage.ts")!;

const now = new Date("2026-12-03T06:23:00Z");
const accountId = "26f8a373d52d06677bba9537fd885e72";

function response(storage: [string, number][], operations: [string, number][]): R2UsageResponse {
  return {
    data: {
      viewer: {
        accounts: [
          {
            storage: storage.map(([bucketName, payloadSize]) => ({
              max: { payloadSize, metadataSize: 10 },
              dimensions: { bucketName },
            })),
            operations: operations.map(([actionType, requests]) => ({
              sum: { requests },
              dimensions: { actionType },
            })),
          },
        ],
      },
    },
  };
}

describe("R2の使用量を確かめるワークフロー", () => {
  it("定期的に実行し、手動でも実行できる", () => {
    expect(workflow.on.schedule).toHaveLength(1);
    expect(workflow.on).toHaveProperty("workflow_dispatch");
  });

  it("本番のアカウントとKVに使用量を書く", () => {
    expect(checkStep.env?.CLOUDFLARE_ACCOUNT_ID).toBe(config.cloudflare?.account_id);
    expect(checkStep.env?.KV_NAMESPACE_ID).toBe(config.cloudflare?.kv_namespaces?.[0]?.id);
  });

  it("使用量の確認専用のAPIトークンだけを渡す", () => {
    const secrets = steps.flatMap((step) =>
      Object.values(step.env ?? {}).flatMap((value) =>
        [...value.matchAll(/secrets\.(\w+)/gu)].map((match) => match[1]),
      ),
    );
    expect(secrets).toEqual(["CLOUDFLARE_R2_USAGE_API_TOKEN"]);
  });

  it("警告と停止の割合をリポジトリの変数で変えられる", () => {
    expect(checkStep.env?.R2_WARN_RATIO).toBe("${{ vars.R2_WARN_RATIO }}");
    expect(checkStep.env?.R2_BLOCK_RATIO).toBe("${{ vars.R2_BLOCK_RATIO }}");
  });
});

describe("billingPeriod", () => {
  it("UTCの月初から今までを集計する", () => {
    expect(billingPeriod(now)).toEqual({
      start: "2026-12-01T00:00:00.000Z",
      end: "2026-12-03T06:23:00.000Z",
    });
  });
});

describe("usageFromResponse", () => {
  it("全バケットのストレージの最大値を足し、操作をClass A・Bに分けて数える", () => {
    const usage = usageFromResponse(
      response(
        [
          ["card-manager-card-images", 1000],
          ["card-manager-pr-1", 500],
        ],
        [
          ["PutObject", 3],
          ["ListObjects", 2],
          ["GetObject", 7],
          ["HeadObject", 1],
          ["DeleteObject", 100],
        ],
      ),
    );
    expect(usage).toEqual({ storageBytes: 1520, classAOperations: 5, classBOperations: 8 });
  });

  it("GraphQLのエラーは失敗させる", () => {
    expect(() =>
      usageFromResponse({ data: null, errors: [{ message: "not authorized" }] }),
    ).toThrow(/not authorized/u);
  });

  it("アカウントが返らなければ失敗させる", () => {
    expect(() => usageFromResponse({ data: { viewer: { accounts: [] } } })).toThrow();
  });
});

describe("thresholdsFromEnv", () => {
  it("変数が未設定なら既定の割合を使う", () => {
    expect(thresholdsFromEnv({ R2_WARN_RATIO: "", R2_BLOCK_RATIO: undefined })).toEqual(
      DEFAULT_R2_USAGE_THRESHOLDS,
    );
  });

  it("変数で割合を変えられる", () => {
    expect(thresholdsFromEnv({ R2_WARN_RATIO: "0.5", R2_BLOCK_RATIO: "0.9" })).toEqual({
      warnRatio: 0.5,
      blockRatio: 0.9,
    });
  });

  it("範囲外や警告が停止より大きい設定は失敗させる", () => {
    expect(() => thresholdsFromEnv({ R2_WARN_RATIO: "80" })).toThrow();
    expect(() => thresholdsFromEnv({ R2_BLOCK_RATIO: "abc" })).toThrow();
    expect(() => thresholdsFromEnv({ R2_WARN_RATIO: "0.9", R2_BLOCK_RATIO: "0.8" })).toThrow();
  });
});

describe("usageProblem", () => {
  const thresholds = DEFAULT_R2_USAGE_THRESHOLDS;
  const empty = { storageBytes: 0, classAOperations: 0, classBOperations: 0 };

  it("無料枠に余裕があればワークフローを失敗させない", () => {
    expect(usageProblem(usageSnapshot(empty, thresholds, now))).toBeNull();
  });

  it("警告の割合に達したら失敗させて知らせる", () => {
    const usage = { ...empty, classAOperations: 800_000 };
    expect(usageProblem(usageSnapshot(usage, thresholds, now))).toContain("80%");
  });

  it("停止の割合に達したら保存を止めたことを知らせる", () => {
    const usage = { ...empty, storageBytes: 9_500_000_000 };
    expect(usageProblem(usageSnapshot(usage, thresholds, now))).toContain("保存を止めました");
  });

  it("ログに各指標の使用量と割合を出す", () => {
    const report = usageReport(
      usageSnapshot({ ...empty, classBOperations: 1_000_000 }, thresholds, now),
    );
    expect(report).toContain("Class B 操作: 1000000 (無料枠の 10.0%)");
  });
});

describe("Cloudflare APIの呼び出し", () => {
  it("今月の使用量をGraphQLで問い合わせる", async () => {
    const calls: { url: string; body: string; headers: Record<string, string> }[] = [];
    const usage = await fetchR2Usage("secret", accountId, now, async (url, init) => {
      calls.push({ url, body: init.body, headers: init.headers });
      return new Response(JSON.stringify(response([["a", 1]], [["PutObject", 1]])));
    });
    expect(usage.classAOperations).toBe(1);
    expect(calls[0]!.url).toBe("https://api.cloudflare.com/client/v4/graphql");
    expect(calls[0]!.headers.Authorization).toBe("Bearer secret");
    expect(JSON.parse(calls[0]!.body).variables).toEqual({
      accountTag: accountId,
      start: "2026-12-01T00:00:00.000Z",
      end: "2026-12-03T06:23:00.000Z",
    });
  });

  it("Workerが読むKVのキーに、保存を止めるかの判断に使える形で書く", async () => {
    const calls: { url: string; method: string; body: string }[] = [];
    const usage = { storageBytes: 0, classAOperations: 990_000, classBOperations: 0 };
    const snapshot = usageSnapshot(usage, DEFAULT_R2_USAGE_THRESHOLDS, now);
    await storeSnapshot("secret", accountId, "ns", snapshot, async (url, init) => {
      calls.push({ url, method: init.method, body: init.body });
      return new Response("{}");
    });
    expect(calls[0]!.method).toBe("PUT");
    expect(calls[0]!.url).toMatch(
      new RegExp(`/storage/kv/namespaces/ns/values/${R2_USAGE_KV_KEY}$`, "u"),
    );
    expect(uploadsBlocked(JSON.parse(calls[0]!.body), now)).toBe(true);
  });

  it("APIが失敗したらステータスを含めて失敗させる", async () => {
    const failing = fetchR2Usage(
      "secret",
      accountId,
      now,
      async () => new Response("denied", { status: 403 }),
    );
    await expect(failing).rejects.toThrow(/HTTP 403/u);
  });
});
