import { readFileSync } from "node:fs";
import { describe, expect, it } from "vite-plus/test";
import { parse } from "yaml";
import {
  expiryProblems,
  expirySummary,
  remainingDays,
  verifyDeployToken,
  type VerifiedToken,
} from "../scripts/check-deploy-token-expiry";

type Step = { uses?: string; run?: string; env?: Record<string, string> };
type Job = { needs?: unknown; steps: Step[] };

const workflow = parse(readFileSync(".github/workflows/refresh-service-token.yml", "utf8")) as {
  jobs: Record<string, Job>;
};
const job = workflow.jobs["check-deploy-token"]!;

const DAY_MS = 24 * 60 * 60 * 1000;
const now = new Date("2026-12-07T03:17:00Z");
const accountId = "0123456789abcdef0123456789abcdef";

function token(overrides: Partial<VerifiedToken> = {}): VerifiedToken {
  return {
    id: "ed17574386854bf78a67040be0a770b0",
    status: "active",
    expires_on: new Date(now.getTime() + 365 * DAY_MS).toISOString(),
    ...overrides,
  };
}

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status });
}

describe("デプロイ用APIトークンの期限確認のワークフロー", () => {
  it("Service Tokenのrefreshとは別のジョブにし、refreshが失敗しても期限を確認する", () => {
    expect(job.needs).toBeUndefined();
    expect(Object.keys(workflow.jobs)).toContain("refresh");
  });

  it("デプロイ用のAPIトークンだけを渡す", () => {
    const secrets = job.steps.flatMap((step) =>
      Object.values(step.env ?? {}).flatMap((value) =>
        [...value.matchAll(/secrets\.(\w+)/gu)].map((match) => match[1]),
      ),
    );
    expect(new Set(secrets)).toEqual(new Set(["CLOUDFLARE_API_TOKEN"]));
  });

  it("期限確認のスクリプトを実行する", () => {
    expect(job.steps.map((step) => step.run)).toContain(
      "node scripts/check-deploy-token-expiry.ts",
    );
  });
});

describe("remainingDays", () => {
  it("期限までの日数を切り捨てで数える", () => {
    expect(remainingDays(new Date(now.getTime() + 30 * DAY_MS - 1).toISOString(), now)).toBe(29);
    expect(remainingDays(new Date(now.getTime() + 30 * DAY_MS).toISOString(), now)).toBe(30);
  });

  it("解釈できない期限にはundefinedを返す", () => {
    expect(remainingDays("someday", now)).toBeUndefined();
  });
});

describe("expiryProblems", () => {
  it("activeで期限まで30日以上あれば問題なしとする", () => {
    expect(expiryProblems(token(), now)).toEqual([]);
    const justEnough = token({ expires_on: new Date(now.getTime() + 30 * DAY_MS).toISOString() });
    expect(expiryProblems(justEnough, now)).toEqual([]);
  });

  it("期限まで30日を切ったら失敗させる", () => {
    const soon = token({ expires_on: new Date(now.getTime() + 29 * DAY_MS).toISOString() });
    expect(expiryProblems(soon, now)).toHaveLength(1);
  });

  it("期限を過ぎていたら失敗させる", () => {
    const past = token({ status: "expired", expires_on: "2026-12-01T00:00:00Z" });
    expect(expiryProblems(past, now)).toHaveLength(2);
  });

  it("activeでないトークンは期限に関係なく失敗させる", () => {
    expect(expiryProblems(token({ status: "disabled" }), now)).toHaveLength(1);
  });

  it("期限のないトークンは失敗させない", () => {
    expect(expiryProblems(token({ expires_on: undefined }), now)).toEqual([]);
  });

  it("解釈できない期限は失敗させる", () => {
    expect(expiryProblems(token({ expires_on: "someday" }), now)).toHaveLength(1);
  });
});

describe("expirySummary", () => {
  it("トークンの種類・期限・残り日数をログに出し、トークンの値は含めない", () => {
    const summary = expirySummary({ owner: "account", token: token() }, now);
    expect(summary).toContain("アカウントのトークン");
    expect(summary).toContain(token().expires_on);
    expect(summary).toContain("残り 365 日");
  });

  it("期限がなければそう伝える", () => {
    const summary = expirySummary({ owner: "user", token: token({ expires_on: undefined }) }, now);
    expect(summary).toContain("期限はありません");
  });
});

describe("verifyDeployToken", () => {
  it("ユーザーのトークンとして検証できればその結果を使う", async () => {
    const urls: string[] = [];
    const verification = await verifyDeployToken("secret", accountId, async (url) => {
      urls.push(url);
      return jsonResponse(200, { success: true, errors: [], result: token() });
    });
    expect(verification).toEqual({ owner: "user", token: token() });
    expect(urls).toEqual(["https://api.cloudflare.com/client/v4/user/tokens/verify"]);
  });

  it("ユーザーのトークンとして検証できなければアカウントのトークンとして検証する", async () => {
    const verification = await verifyDeployToken("secret", accountId, async (url) =>
      url.includes("/user/")
        ? jsonResponse(401, {
            success: false,
            errors: [{ code: 1000, message: "Invalid API Token" }],
          })
        : jsonResponse(200, { success: true, errors: [], result: token() }),
    );
    expect(verification.owner).toBe("account");
  });

  it("APIトークンをAuthorizationヘッダーでだけ送る", async () => {
    const calls: { url: string; headers: Record<string, string> }[] = [];
    await verifyDeployToken("secret", accountId, async (url, init) => {
      calls.push({ url, headers: init.headers });
      return jsonResponse(200, { success: true, errors: [], result: token() });
    });
    expect(calls).toEqual([
      {
        url: expect.not.stringContaining("secret"),
        headers: { Authorization: "Bearer secret" },
      },
    ]);
  });

  it("どちらでも検証できなければ、両方のエラーを含めて失敗させる", async () => {
    const failing = verifyDeployToken("secret", accountId, async () =>
      jsonResponse(401, { success: false, errors: [{ code: 1000, message: "Invalid API Token" }] }),
    );
    await expect(failing).rejects.toThrow(
      /user\/tokens\/verify[\s\S]*accounts\/.*\/tokens\/verify/u,
    );
  });

  it("JSONでない応答でも失敗の理由を伝える", async () => {
    const failing = verifyDeployToken(
      "secret",
      accountId,
      async () => new Response("<html>Bad gateway</html>", { status: 502 }),
    );
    await expect(failing).rejects.toThrow(/HTTP 502/u);
  });
});
