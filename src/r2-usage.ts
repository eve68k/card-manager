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

export const R2_USAGE_STALE_MS = 24 * 60 * 60 * 1000;

export const R2_UPLOADS_BLOCKED_MESSAGE = "容量の上限に近いため、画像を保存できません";

function billingMonth(date: Date): string {
  return date.toISOString().slice(0, 7);
}

function parseSnapshot(stored: unknown): R2UsageSnapshot | null {
  const parsed = r2UsageSnapshotSchema.safeParse(stored);
  return parsed.success ? parsed.data : null;
}

function currentUsage(snapshot: R2UsageSnapshot, now: Date): R2Usage {
  if (billingMonth(new Date(snapshot.checkedAt)) === billingMonth(now)) return snapshot.usage;
  return { storageBytes: snapshot.usage.storageBytes, classAOperations: 0, classBOperations: 0 };
}

function currentLevel(snapshot: R2UsageSnapshot, now: Date): R2UsageLevel {
  return usageLevel(currentUsage(snapshot, now), snapshot.thresholds);
}

export function uploadsBlocked(stored: unknown, now: Date): boolean {
  const snapshot = parseSnapshot(stored);
  return snapshot !== null && currentLevel(snapshot, now) === "block";
}

function percent(ratio: number): string {
  return `${Math.floor(ratio * 100)}%`;
}

export type R2UsageNotice = { severity: "caution" | "danger"; text: string };

export function r2UsageNotices(stored: unknown, now: Date): R2UsageNotice[] {
  const snapshot = parseSnapshot(stored);
  if (!snapshot) return [{ severity: "caution", text: "画像の保存容量を確認できていません" }];
  const notices: R2UsageNotice[] = [];
  if (now.getTime() - Date.parse(snapshot.checkedAt) > R2_USAGE_STALE_MS) {
    notices.push({
      severity: "caution",
      text: "画像の保存容量を24時間以上確認できていません",
    });
  }
  const level = currentLevel(snapshot, now);
  if (level === "block") notices.push({ severity: "danger", text: R2_UPLOADS_BLOCKED_MESSAGE });
  if (level === "warn") {
    const highest = Math.max(...Object.values(usageRatios(currentUsage(snapshot, now))));
    notices.push({
      severity: "caution",
      text: `画像の保存容量が残りわずかです (${percent(highest)})`,
    });
  }
  return notices;
}
