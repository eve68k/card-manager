import { z } from "zod";

export const R2_USAGE_KV_KEY = "r2-usage";

export const R2_FREE_TIER = {
  storageBytes: 10 * 1_000_000_000,
  classAOperations: 1_000_000,
  classBOperations: 10_000_000,
} as const;

export const CLASS_A_ACTIONS: ReadonlySet<string> = new Set([
  "ListBuckets",
  "PutBucket",
  "ListObjects",
  "PutObject",
  "CopyObject",
  "CompleteMultipartUpload",
  "CreateMultipartUpload",
  "LifecycleStorageTierTransition",
  "ListMultipartUploads",
  "UploadPart",
  "UploadPartCopy",
  "ListParts",
  "PutBucketEncryption",
  "PutBucketCors",
  "PutBucketLifecycleConfiguration",
]);

export const FREE_ACTIONS: ReadonlySet<string> = new Set([
  "DeleteObject",
  "DeleteBucket",
  "AbortMultipartUpload",
]);

export type R2Usage = {
  storageBytes: number;
  classAOperations: number;
  classBOperations: number;
};

export type R2UsageMetric = keyof R2Usage;

export type R2UsageThresholds = { warnRatio: number; blockRatio: number };

export const DEFAULT_R2_USAGE_THRESHOLDS: R2UsageThresholds = { warnRatio: 0.8, blockRatio: 0.95 };

export type R2UsageLevel = "ok" | "warn" | "block";

export const r2UsageSnapshotSchema = z.object({
  checkedAt: z.iso.datetime(),
  level: z.enum(["ok", "warn", "block"]),
  usage: z.object({
    storageBytes: z.number(),
    classAOperations: z.number(),
    classBOperations: z.number(),
  }),
  thresholds: z.object({ warnRatio: z.number(), blockRatio: z.number() }),
});

export type R2UsageSnapshot = z.infer<typeof r2UsageSnapshotSchema>;

export function actionClass(actionType: string): "A" | "B" | "free" {
  if (FREE_ACTIONS.has(actionType)) return "free";
  return CLASS_A_ACTIONS.has(actionType) ? "A" : "B";
}

export function usageRatios(usage: R2Usage): Record<R2UsageMetric, number> {
  return {
    storageBytes: usage.storageBytes / R2_FREE_TIER.storageBytes,
    classAOperations: usage.classAOperations / R2_FREE_TIER.classAOperations,
    classBOperations: usage.classBOperations / R2_FREE_TIER.classBOperations,
  };
}

export function usageLevel(usage: R2Usage, thresholds: R2UsageThresholds): R2UsageLevel {
  const highest = Math.max(...Object.values(usageRatios(usage)));
  if (highest >= thresholds.blockRatio) return "block";
  return highest >= thresholds.warnRatio ? "warn" : "ok";
}

function billingMonth(date: Date): string {
  return date.toISOString().slice(0, 7);
}

export function uploadsBlocked(stored: unknown, now: Date): boolean {
  const parsed = r2UsageSnapshotSchema.safeParse(stored);
  if (!parsed.success || parsed.data.level !== "block") return false;
  const storageBlocked =
    usageRatios(parsed.data.usage).storageBytes >= parsed.data.thresholds.blockRatio;
  return storageBlocked || billingMonth(new Date(parsed.data.checkedAt)) === billingMonth(now);
}

export const R2_UPLOADS_BLOCKED_MESSAGE =
  "R2 の無料枠の上限に近づいたため、名刺の画像の保存を止めています。";
