import { defineScheduled } from "void";
import { env } from "void/env";
import { kv } from "#backend/kv";
import {
  R2_USAGE_KV_KEY,
  recordR2Usage,
  usageLevel,
  usageReport,
} from "#features/storage-usage/server";

export const cron = "7 * * * *";

export default defineScheduled(async (controller, bindings) => {
  const snapshot = await recordR2Usage({
    apiToken: env.CLOUDFLARE_ANALYTICS_API_TOKEN,
    vars: bindings,
    now: new Date(controller.scheduledTime),
    save: (value) => kv.put(R2_USAGE_KV_KEY, value),
  });
  console.log(
    [
      "R2 の使用量",
      `level: ${usageLevel(snapshot.usage, snapshot.thresholds)}`,
      ...usageReport(snapshot),
    ].join("\n"),
  );
});
