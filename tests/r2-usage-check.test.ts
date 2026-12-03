import { describe, expect, it } from "vite-plus/test";
import config from "../void.config";
import { cron } from "../crons/r2-usage";
import {
  billingPeriod,
  fetchR2Usage,
  recordR2Usage,
  thresholdsFromVars,
  usageFromResponse,
  usageReport,
  usageSnapshot,
  type R2UsageResponse,
} from "../src/r2-usage-check";
import { DEFAULT_R2_USAGE_THRESHOLDS, uploadsBlocked, type R2UsageSnapshot } from "../src/r2-usage";

const now = new Date("2026-12-03T06:07:00Z");
const accountId = "26f8a373d52d06677bba9537fd885e72";
const vars = { CLOUDFLARE_ACCOUNT_ID: accountId, R2_WARN_RATIO: "0.8", R2_BLOCK_RATIO: "0.95" };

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

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status });
}

describe("R2の使用量を確かめるCron", () => {
  it("1時間ごとに実行し、記録が24時間古くなる前に何度も更新する", () => {
    expect(cron).toBe("7 * * * *");
  });

  it("本番と同じアカウントの使用量を問い合わせる", () => {
    expect(config.worker?.vars?.CLOUDFLARE_ACCOUNT_ID).toBe(config.cloudflare?.account_id);
  });

  it("既定では80%で警告し、95%で保存を止める", () => {
    expect(thresholdsFromVars(config.worker?.vars ?? {})).toEqual(DEFAULT_R2_USAGE_THRESHOLDS);
  });
});

describe("billingPeriod", () => {
  it("UTCの月初から今までを集計する", () => {
    expect(billingPeriod(now)).toEqual({
      start: "2026-12-01T00:00:00.000Z",
      end: "2026-12-03T06:07:00.000Z",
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

describe("thresholdsFromVars", () => {
  it("変数が未設定なら既定の割合を使う", () => {
    expect(thresholdsFromVars({ R2_WARN_RATIO: "", R2_BLOCK_RATIO: undefined })).toEqual(
      DEFAULT_R2_USAGE_THRESHOLDS,
    );
  });

  it("変数で割合を変えられる", () => {
    expect(thresholdsFromVars({ R2_WARN_RATIO: "0.5", R2_BLOCK_RATIO: "0.9" })).toEqual({
      warnRatio: 0.5,
      blockRatio: 0.9,
    });
  });

  it("範囲外や警告が停止より大きい設定は失敗させる", () => {
    expect(() => thresholdsFromVars({ R2_WARN_RATIO: "80" })).toThrow();
    expect(() => thresholdsFromVars({ R2_BLOCK_RATIO: "abc" })).toThrow();
    expect(() => thresholdsFromVars({ R2_WARN_RATIO: "0.9", R2_BLOCK_RATIO: "0.8" })).toThrow();
  });
});

describe("usageReport", () => {
  it("ログに各指標の使用量と割合を出す", () => {
    const usage = { storageBytes: 0, classAOperations: 0, classBOperations: 1_000_000 };
    const report = usageReport(usageSnapshot(usage, DEFAULT_R2_USAGE_THRESHOLDS, now));
    expect(report).toContain("Class B 操作: 1000000 (無料枠の 10.0%)");
  });
});

describe("fetchR2Usage", () => {
  it("今月の使用量をAPIトークンでGraphQLに問い合わせる", async () => {
    const calls: { url: string; body: string; headers: Record<string, string> }[] = [];
    const usage = await fetchR2Usage("secret", accountId, now, async (url, init) => {
      calls.push({ url, body: init.body, headers: init.headers });
      return json(response([["a", 1]], [["PutObject", 1]]));
    });
    expect(usage.classAOperations).toBe(1);
    expect(calls[0]!.url).toBe("https://api.cloudflare.com/client/v4/graphql");
    expect(calls[0]!.headers.Authorization).toBe("Bearer secret");
    expect(JSON.parse(calls[0]!.body).variables).toEqual({
      accountTag: accountId,
      start: "2026-12-01T00:00:00.000Z",
      end: "2026-12-03T06:07:00.000Z",
    });
  });

  it("HTTPのエラーはステータスを含めて失敗させる", async () => {
    const failing = fetchR2Usage(
      "secret",
      accountId,
      now,
      async () => new Response("denied", { status: 403 }),
    );
    await expect(failing).rejects.toThrow(/HTTP 403/u);
  });

  it("200でもerrorsを返したら失敗させる", async () => {
    const failing = fetchR2Usage("secret", accountId, now, async () =>
      json({ data: null, errors: [{ message: "does not have access to the path" }] }),
    );
    await expect(failing).rejects.toThrow(/does not have access/u);
  });
});

describe("recordR2Usage", () => {
  it("使用量を、保存を止めるかの判断と画面の表示に使える形で記録する", async () => {
    const saved: R2UsageSnapshot[] = [];
    await recordR2Usage({
      apiToken: "secret",
      vars,
      now,
      save: async (snapshot) => {
        saved.push(snapshot);
      },
      fetchImpl: async () => json(response([], [["PutObject", 990_000]])),
    });
    expect(saved).toHaveLength(1);
    expect(saved[0]!.checkedAt).toBe(now.toISOString());
    expect(uploadsBlocked(saved[0], now)).toBe(true);
  });

  it("APIトークンのSecretが無ければ、記録せずに失敗させる", async () => {
    const saved: unknown[] = [];
    const failing = recordR2Usage({
      apiToken: undefined,
      vars,
      now,
      save: async (snapshot) => {
        saved.push(snapshot);
      },
    });
    await expect(failing).rejects.toThrow(/CLOUDFLARE_ANALYTICS_API_TOKEN/u);
    expect(saved).toEqual([]);
  });

  it("アカウントIDの変数が無ければ失敗させる", async () => {
    const failing = recordR2Usage({ apiToken: "secret", vars: {}, now, save: async () => {} });
    await expect(failing).rejects.toThrow(/CLOUDFLARE_ACCOUNT_ID/u);
  });

  it("問い合わせに失敗したら記録を上書きしない", async () => {
    const saved: unknown[] = [];
    const failing = recordR2Usage({
      apiToken: "secret",
      vars,
      now,
      save: async (snapshot) => {
        saved.push(snapshot);
      },
      fetchImpl: async () => json({ errors: [{ message: "boom" }] }),
    });
    await expect(failing).rejects.toThrow();
    expect(saved).toEqual([]);
  });
});
