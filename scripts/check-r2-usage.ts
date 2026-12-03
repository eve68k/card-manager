import {
  actionClass,
  DEFAULT_R2_USAGE_THRESHOLDS,
  R2_USAGE_KV_KEY,
  usageLevel,
  usageRatios,
  type R2Usage,
  type R2UsageMetric,
  type R2UsageSnapshot,
  type R2UsageThresholds,
} from "../src/r2-usage.ts";

const API = "https://api.cloudflare.com/client/v4";

type Fetch = (
  url: string,
  init: { method: string; headers: Record<string, string>; body: string },
) => Promise<Response>;

export const R2_USAGE_QUERY = `query R2Usage($accountTag: string!, $start: Time!, $end: Time!) {
  viewer {
    accounts(filter: { accountTag: $accountTag }) {
      storage: r2StorageAdaptiveGroups(limit: 10000, filter: { datetime_geq: $start, datetime_lt: $end }) {
        max { payloadSize metadataSize }
        dimensions { bucketName }
      }
      operations: r2OperationsAdaptiveGroups(limit: 10000, filter: { datetime_geq: $start, datetime_lt: $end }) {
        sum { requests }
        dimensions { actionType }
      }
    }
  }
}`;

export type R2UsageResponse = {
  data?: {
    viewer?: {
      accounts?: {
        storage: {
          max: { payloadSize: number; metadataSize: number };
          dimensions: { bucketName: string };
        }[];
        operations: { sum: { requests: number }; dimensions: { actionType: string } }[];
      }[];
    };
  } | null;
  errors?: { message: string }[] | null;
};

const METRIC_LABELS: Record<R2UsageMetric, string> = {
  storageBytes: "ストレージ",
  classAOperations: "Class A 操作",
  classBOperations: "Class B 操作",
};

export function billingPeriod(now: Date): { start: string; end: string } {
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  return { start: start.toISOString(), end: now.toISOString() };
}

export function usageFromResponse(response: R2UsageResponse): R2Usage {
  if (response.errors?.length) {
    throw new Error(
      `R2 の使用量を取得できませんでした: ${response.errors.map((e) => e.message).join(", ")}`,
    );
  }
  const account = response.data?.viewer?.accounts?.[0];
  if (!account) throw new Error("R2 の使用量の応答にアカウントがありません");
  const usage: R2Usage = { storageBytes: 0, classAOperations: 0, classBOperations: 0 };
  for (const group of account.storage) {
    usage.storageBytes += group.max.payloadSize + group.max.metadataSize;
  }
  for (const group of account.operations) {
    const kind = actionClass(group.dimensions.actionType);
    if (kind === "A") usage.classAOperations += group.sum.requests;
    if (kind === "B") usage.classBOperations += group.sum.requests;
  }
  return usage;
}

function parseRatio(name: string, raw: string | undefined, fallback: number): number {
  if (raw === undefined || raw === "") return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0 || value > 1) {
    throw new Error(`${name} は 0 より大きく 1 以下の数にしてください (実際: ${raw})`);
  }
  return value;
}

export function thresholdsFromEnv(env: Record<string, string | undefined>): R2UsageThresholds {
  const warnRatio = parseRatio(
    "R2_WARN_RATIO",
    env.R2_WARN_RATIO,
    DEFAULT_R2_USAGE_THRESHOLDS.warnRatio,
  );
  const blockRatio = parseRatio(
    "R2_BLOCK_RATIO",
    env.R2_BLOCK_RATIO,
    DEFAULT_R2_USAGE_THRESHOLDS.blockRatio,
  );
  if (warnRatio > blockRatio) {
    throw new Error(
      `R2_WARN_RATIO (${warnRatio}) は R2_BLOCK_RATIO (${blockRatio}) 以下にしてください`,
    );
  }
  return { warnRatio, blockRatio };
}

export function usageSnapshot(
  usage: R2Usage,
  thresholds: R2UsageThresholds,
  now: Date,
): R2UsageSnapshot {
  return { checkedAt: now.toISOString(), level: usageLevel(usage, thresholds), usage, thresholds };
}

export function usageReport(snapshot: R2UsageSnapshot): string[] {
  const ratios = usageRatios(snapshot.usage);
  return (Object.keys(ratios) as R2UsageMetric[]).map(
    (metric) =>
      `${METRIC_LABELS[metric]}: ${snapshot.usage[metric]} (無料枠の ${(ratios[metric] * 100).toFixed(1)}%)`,
  );
}

export function usageProblem(snapshot: R2UsageSnapshot): string | null {
  const { warnRatio, blockRatio } = snapshot.thresholds;
  if (snapshot.level === "block") {
    return `R2 の使用量が無料枠の ${blockRatio * 100}% に達したため、名刺の画像の保存を止めました。不要な画像を消すか、翌月まで待ってください`;
  }
  if (snapshot.level === "warn") {
    return `R2 の使用量が無料枠の ${warnRatio * 100}% に達しました。${blockRatio * 100}% に達すると名刺の画像の保存を止めます`;
  }
  return null;
}

async function cloudflareRequest(
  fetchImpl: Fetch,
  apiToken: string,
  url: string,
  method: string,
  contentType: string,
  body: string,
): Promise<Response> {
  const response = await fetchImpl(url, {
    method,
    headers: { Authorization: `Bearer ${apiToken}`, "Content-Type": contentType },
    body,
  });
  if (!response.ok) {
    const text = await response.text().catch(() => "");
    throw new Error(
      `${method} ${url.replace(API, "")} が失敗しました (HTTP ${response.status}) ${text}`.trimEnd(),
    );
  }
  return response;
}

export async function fetchR2Usage(
  apiToken: string,
  accountId: string,
  now: Date,
  fetchImpl: Fetch = fetch,
): Promise<R2Usage> {
  const response = await cloudflareRequest(
    fetchImpl,
    apiToken,
    `${API}/graphql`,
    "POST",
    "application/json",
    JSON.stringify({
      query: R2_USAGE_QUERY,
      variables: { accountTag: accountId, ...billingPeriod(now) },
    }),
  );
  return usageFromResponse((await response.json()) as R2UsageResponse);
}

export async function storeSnapshot(
  apiToken: string,
  accountId: string,
  namespaceId: string,
  snapshot: R2UsageSnapshot,
  fetchImpl: Fetch = fetch,
): Promise<void> {
  await cloudflareRequest(
    fetchImpl,
    apiToken,
    `${API}/accounts/${accountId}/storage/kv/namespaces/${namespaceId}/values/${R2_USAGE_KV_KEY}`,
    "PUT",
    "text/plain",
    JSON.stringify(snapshot),
  );
}

function requiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`環境変数 ${name} がありません`);
  return value;
}

async function main(): Promise<void> {
  const apiToken = requiredEnv("CLOUDFLARE_API_TOKEN");
  const accountId = requiredEnv("CLOUDFLARE_ACCOUNT_ID");
  const thresholds = thresholdsFromEnv(process.env);
  const now = new Date();
  const usage = await fetchR2Usage(apiToken, accountId, now);
  const snapshot = usageSnapshot(usage, thresholds, now);
  await storeSnapshot(apiToken, accountId, requiredEnv("KV_NAMESPACE_ID"), snapshot);
  for (const line of usageReport(snapshot)) console.log(line);
  const problem = usageProblem(snapshot);
  if (problem) throw new Error(problem);
}

if (import.meta.main) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
