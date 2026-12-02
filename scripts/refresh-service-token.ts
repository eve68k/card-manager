const API = "https://api.cloudflare.com/client/v4";
const DAY_MS = 24 * 60 * 60 * 1000;
const PER_PAGE = 1000;

export const MIN_REMAINING_DAYS = 21;
export const EXPIRY_TOLERANCE_MS = 10 * 60 * 1000;

export type ServiceToken = {
  id: string;
  name: string;
  client_id: string;
  duration: string;
  expires_at: string;
};

type CloudflareResponse<T> = {
  success: boolean;
  errors: { code: number; message: string }[];
  result: T;
  result_info?: { page: number; total_pages: number };
};

const UNIT_MS: Record<string, number> = {
  ns: 1e-6,
  us: 1e-3,
  µs: 1e-3,
  ms: 1,
  s: 1000,
  m: 60 * 1000,
  h: 60 * 60 * 1000,
};

export function durationMs(duration: string): number | "forever" | undefined {
  if (duration === "forever") return "forever";
  const parts = [...duration.matchAll(/(\d+(?:\.\d+)?)(ns|us|µs|ms|s|m|h)/gu)];
  if (parts.length === 0 || parts.map((part) => part[0]).join("") !== duration) return undefined;
  return parts.reduce((total, [, value, unit]) => total + Number(value) * UNIT_MS[unit!]!, 0);
}

export function tokenWithClientId(
  tokens: readonly ServiceToken[],
  clientId: string,
): ServiceToken | undefined {
  return tokens.find((token) => token.client_id === clientId);
}

export function refreshedExpiryProblems(token: ServiceToken, refreshedAt: Date): string[] {
  const duration = durationMs(token.duration);
  if (duration === "forever") {
    return [
      `Service Token「${token.name}」は無期限 (duration: forever) です。refresh は不要なので、このワークフローを消してください`,
    ];
  }
  if (duration === undefined) {
    return [`Service Token「${token.name}」の duration を解釈できません: ${token.duration}`];
  }
  const expiresAt = Date.parse(token.expires_at);
  if (Number.isNaN(expiresAt)) {
    return [`Service Token「${token.name}」の expires_at を解釈できません: ${token.expires_at}`];
  }
  const problems: string[] = [];
  if (expiresAt < refreshedAt.getTime() + duration - EXPIRY_TOLERANCE_MS) {
    problems.push(
      `refresh 後の期限 ${token.expires_at} が「refresh した時刻 + duration (${token.duration})」より前です。refresh が効いていない可能性があります`,
    );
  }
  if (expiresAt < refreshedAt.getTime() + MIN_REMAINING_DAYS * DAY_MS) {
    problems.push(
      `refresh 後の期限 ${token.expires_at} まで ${MIN_REMAINING_DAYS} 日ありません。週 1 回の refresh が数回失敗しただけで期限が切れるので、Service Token の duration を延ばしてください (今は ${token.duration})`,
    );
  }
  return problems;
}

function requiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`環境変数 ${name} がありません`);
  return value;
}

async function cloudflare<T>(
  apiToken: string,
  method: "GET" | "POST",
  path: string,
): Promise<CloudflareResponse<T>> {
  const response = await fetch(`${API}${path}`, {
    method,
    headers: { Authorization: `Bearer ${apiToken}` },
  });
  const body = (await response.json()) as CloudflareResponse<T>;
  if (!response.ok || !body.success) {
    const errors = body.errors?.map((error) => `${error.code}: ${error.message}`).join(", ");
    throw new Error(`${method} ${path} が失敗しました (HTTP ${response.status}) ${errors ?? ""}`);
  }
  return body;
}

async function listServiceTokens(apiToken: string, accountId: string): Promise<ServiceToken[]> {
  const tokens: ServiceToken[] = [];
  for (let page = 1; ; page++) {
    const body = await cloudflare<ServiceToken[]>(
      apiToken,
      "GET",
      `/accounts/${accountId}/access/service_tokens?per_page=${PER_PAGE}&page=${page}`,
    );
    tokens.push(...body.result);
    if (page >= (body.result_info?.total_pages ?? 1)) return tokens;
  }
}

async function main(): Promise<void> {
  const apiToken = requiredEnv("CLOUDFLARE_SERVICE_TOKEN_REFRESH_API_TOKEN");
  const accountId = requiredEnv("CLOUDFLARE_ACCOUNT_ID");
  const clientId = requiredEnv("CF_ACCESS_CLIENT_ID");

  const token = tokenWithClientId(await listServiceTokens(apiToken, accountId), clientId);
  if (!token) {
    throw new Error(
      "CF_ACCESS_CLIENT_ID に一致する Service Token がアカウントにありません。Token を作り直したなら GitHub の Secrets を差し替えてください",
    );
  }
  console.log(`Service Token「${token.name}」の現在の期限: ${token.expires_at}`);

  const refreshedAt = new Date();
  const { result: refreshed } = await cloudflare<ServiceToken>(
    apiToken,
    "POST",
    `/accounts/${accountId}/access/service_tokens/${token.id}/refresh`,
  );
  console.log(`Service Token「${refreshed.name}」の新しい期限: ${refreshed.expires_at}`);

  const problems = refreshedExpiryProblems(refreshed, refreshedAt);
  if (problems.length > 0) throw new Error(problems.join("\n"));
}

if (import.meta.main) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
