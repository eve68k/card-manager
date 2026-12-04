import { kv } from "void/kv";
import { R2_USAGE_KV_KEY, r2UsageNotices, uploadsBlocked, type R2UsageNotice } from "./r2-usage";

export async function loadR2UsageNotices(now: Date = new Date()): Promise<R2UsageNotice[]> {
  return r2UsageNotices(await kv.get(R2_USAGE_KV_KEY), now);
}

export async function r2UploadsBlocked(now: Date = new Date()): Promise<boolean> {
  return uploadsBlocked(await kv.get(R2_USAGE_KV_KEY), now);
}
