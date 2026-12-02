const API = "https://api.cloudflare.com/client/v4";
const DAY_MS = 24 * 60 * 60 * 1000;

export const MIN_REMAINING_DAYS = 30;

export type TokenOwner = "user" | "account";

export type VerifiedToken = {
  id: string;
  status: string;
  expires_on?: string;
  not_before?: string;
};

export type Verification = { owner: TokenOwner; token: VerifiedToken };

type VerifyResponse = {
  success?: boolean;
  errors?: { code: number; message: string }[];
  result?: VerifiedToken;
};

type Fetch = (url: string, init: { headers: Record<string, string> }) => Promise<Response>;

export function verifyPaths(accountId: string): Record<TokenOwner, string> {
  return {
    user: "/user/tokens/verify",
    account: `/accounts/${accountId}/tokens/verify`,
  };
}

export function remainingDays(expiresOn: string, now: Date): number | undefined {
  const expiresAt = Date.parse(expiresOn);
  if (Number.isNaN(expiresAt)) return undefined;
  return Math.floor((expiresAt - now.getTime()) / DAY_MS);
}

export function expirySummary({ owner, token }: Verification, now: Date): string {
  const kind = owner === "user" ? "ユーザー" : "アカウント";
  if (token.expires_on === undefined) {
    return `デプロイ用 API トークン (${kind}のトークン, status: ${token.status}) に期限はありません`;
  }
  const days = remainingDays(token.expires_on, now);
  return `デプロイ用 API トークン (${kind}のトークン, status: ${token.status}) の期限: ${token.expires_on} (残り ${days ?? "不明"} 日)`;
}

export function expiryProblems(token: VerifiedToken, now: Date): string[] {
  const problems: string[] = [];
  if (token.status !== "active") {
    problems.push(
      `デプロイ用 API トークンの status が ${token.status} です。本番デプロイと PR プレビューが失敗します。ダッシュボードで状態を確かめてください`,
    );
  }
  if (token.expires_on === undefined) return problems;
  const days = remainingDays(token.expires_on, now);
  if (days === undefined) {
    problems.push(`デプロイ用 API トークンの expires_on を解釈できません: ${token.expires_on}`);
  } else if (days < MIN_REMAINING_DAYS) {
    problems.push(
      `デプロイ用 API トークンの期限 ${token.expires_on} まで ${MIN_REMAINING_DAYS} 日ありません (残り ${days} 日)。ダッシュボードで期限を延ばしてください`,
    );
  }
  return problems;
}

async function verifyAs(
  fetchImpl: Fetch,
  apiToken: string,
  path: string,
): Promise<{ token: VerifiedToken } | { error: string }> {
  const response = await fetchImpl(`${API}${path}`, {
    headers: { Authorization: `Bearer ${apiToken}` },
  });
  const body = (await response.json().catch(() => ({}))) as VerifyResponse;
  if (response.ok && body.success && body.result) return { token: body.result };
  const errors = body.errors?.map((error) => `${error.code}: ${error.message}`).join(", ") ?? "";
  return { error: `GET ${path} が失敗しました (HTTP ${response.status}) ${errors}`.trimEnd() };
}

export async function verifyDeployToken(
  apiToken: string,
  accountId: string,
  fetchImpl: Fetch = fetch,
): Promise<Verification> {
  const errors: string[] = [];
  for (const [owner, path] of Object.entries(verifyPaths(accountId)) as [TokenOwner, string][]) {
    const outcome = await verifyAs(fetchImpl, apiToken, path);
    if ("token" in outcome) return { owner, token: outcome.token };
    errors.push(outcome.error);
  }
  throw new Error(
    [
      "デプロイ用 API トークンをユーザーのトークンとしてもアカウントのトークンとしても検証できませんでした。トークンが削除されたか、Secret の値が誤っている可能性があります",
      ...errors,
    ].join("\n"),
  );
}

function requiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`環境変数 ${name} がありません`);
  return value;
}

async function main(): Promise<void> {
  const verification = await verifyDeployToken(
    requiredEnv("CLOUDFLARE_API_TOKEN"),
    requiredEnv("CLOUDFLARE_ACCOUNT_ID"),
  );
  const now = new Date();
  console.log(expirySummary(verification, now));
  const problems = expiryProblems(verification.token, now);
  if (problems.length > 0) throw new Error(problems.join("\n"));
}

if (import.meta.main) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
