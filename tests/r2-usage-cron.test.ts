import { describe, expect, it } from "vite-plus/test";
import config from "../void.config";
import { cron } from "../crons/r2-usage";
import { DEFAULT_R2_USAGE_THRESHOLDS, thresholdsFromVars } from "#features/storage-usage/server";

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
