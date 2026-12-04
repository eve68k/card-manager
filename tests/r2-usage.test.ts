import { describe, expect, it } from "vite-plus/test";
import {
  actionClass,
  DEFAULT_R2_USAGE_THRESHOLDS,
  R2_FREE_TIER,
  R2_UPLOADS_BLOCKED_MESSAGE,
  r2UsageNotices,
  uploadsBlocked,
  usageLevel,
  type R2Usage,
  type R2UsageSnapshot,
} from "../src/r2-usage";

const thresholds = DEFAULT_R2_USAGE_THRESHOLDS;
const empty: R2Usage = { storageBytes: 0, classAOperations: 0, classBOperations: 0 };

function snapshot(overrides: Partial<R2UsageSnapshot> = {}): R2UsageSnapshot {
  return {
    checkedAt: "2026-12-03T06:23:00.000Z",
    usage: { ...empty, classAOperations: R2_FREE_TIER.classAOperations },
    thresholds,
    ...overrides,
  };
}

describe("R2の無料枠", () => {
  it("公式の料金ページの値に合わせる", () => {
    expect(R2_FREE_TIER).toEqual({
      storageBytes: 10_000_000_000,
      classAOperations: 1_000_000,
      classBOperations: 10_000_000,
    });
  });

  it("既定では80%で警告し、95%で保存を止める", () => {
    expect(thresholds).toEqual({ warnRatio: 0.8, blockRatio: 0.95 });
  });
});

describe("actionClass", () => {
  it("書き込みと一覧はClass A、読み取りはClass B、削除は無料に分ける", () => {
    expect(actionClass("PutObject")).toBe("A");
    expect(actionClass("ListObjects")).toBe("A");
    expect(actionClass("GetObject")).toBe("B");
    expect(actionClass("HeadObject")).toBe("B");
    expect(actionClass("DeleteObject")).toBe("free");
  });
});

describe("usageLevel", () => {
  it("どの指標も警告の割合に届かなければok", () => {
    expect(usageLevel(empty, thresholds)).toBe("ok");
    expect(usageLevel({ ...empty, storageBytes: 7_999_999_999 }, thresholds)).toBe("ok");
  });

  it("いずれかの指標が警告の割合に達したらwarn", () => {
    expect(usageLevel({ ...empty, storageBytes: 8_000_000_000 }, thresholds)).toBe("warn");
    expect(usageLevel({ ...empty, classBOperations: 9_000_000 }, thresholds)).toBe("warn");
  });

  it("いずれかの指標が停止の割合に達したらblock", () => {
    expect(usageLevel({ ...empty, classAOperations: 950_000 }, thresholds)).toBe("block");
  });

  it("割合は設定で変えられる", () => {
    const usage = { ...empty, classAOperations: 500_000 };
    expect(usageLevel(usage, { warnRatio: 0.3, blockRatio: 0.5 })).toBe("block");
  });
});

describe("uploadsBlocked", () => {
  const now = new Date("2026-12-03T07:00:00Z");

  it("同じ月の記録が停止の割合に達していれば保存を止める", () => {
    expect(uploadsBlocked(snapshot(), now)).toBe(true);
  });

  it("停止の割合に届かなければ保存を止めない", () => {
    expect(uploadsBlocked(snapshot({ usage: empty }), now)).toBe(false);
    const warn = snapshot({ usage: { ...empty, classAOperations: 900_000 } });
    expect(uploadsBlocked(warn, now)).toBe(false);
  });

  it("記録が無い・壊れているときは保存を止めない", () => {
    expect(uploadsBlocked(null, now)).toBe(false);
    expect(uploadsBlocked({ usage: empty }, now)).toBe(false);
  });

  it("操作数で止めた記録は、月が替われば無料枠が戻るので止めない", () => {
    expect(uploadsBlocked(snapshot(), new Date("2027-01-01T00:00:00Z"))).toBe(false);
  });

  it("ストレージで止めた記録は、月が替わっても容量は減らないので止めたままにする", () => {
    const full = snapshot({ usage: { ...empty, storageBytes: R2_FREE_TIER.storageBytes } });
    expect(uploadsBlocked(full, new Date("2027-01-01T00:00:00Z"))).toBe(true);
  });
});

describe("r2UsageNotices", () => {
  const now = new Date("2026-12-03T07:00:00Z");
  const fresh = snapshot({ usage: empty });

  it("記録が新しく、使用量に余裕があれば何も表示しない", () => {
    expect(r2UsageNotices(fresh, now)).toEqual([]);
  });

  it("記録が無い・壊れているときは、容量を確認できていないと注意する", () => {
    const unknown = [{ severity: "caution", text: "画像の保存容量を確認できていません" }];
    expect(r2UsageNotices(null, now)).toEqual(unknown);
    expect(r2UsageNotices({ usage: empty }, now)).toEqual(unknown);
  });

  it("記録が24時間より古ければ、確認できていないと注意する", () => {
    const old = { ...fresh, checkedAt: "2026-12-02T06:59:00.000Z" };
    expect(r2UsageNotices(old, now)).toEqual([
      { severity: "caution", text: "画像の保存容量を24時間以上確認できていません" },
    ]);
    const justInTime = { ...fresh, checkedAt: "2026-12-02T07:00:00.000Z" };
    expect(r2UsageNotices(justInTime, now)).toEqual([]);
  });

  it("警告の割合に達したら、使用率を添えて残りわずかだと注意する", () => {
    const usage = { ...empty, classAOperations: 853_000 };
    expect(r2UsageNotices(snapshot({ usage }), now)).toEqual([
      { severity: "caution", text: "画像の保存容量が残りわずかです (85%)" },
    ]);
  });

  it("停止の割合に達したら、保存できないことを危険として知らせる", () => {
    expect(r2UsageNotices(snapshot(), now)).toEqual([
      { severity: "danger", text: R2_UPLOADS_BLOCKED_MESSAGE },
    ]);
  });

  it("知らせる文言にR2やCronといった内部の用語を含めない", () => {
    const cases = [
      null,
      snapshot({ usage: { ...empty, classAOperations: 853_000 } }),
      snapshot({ checkedAt: "2026-12-01T00:00:00.000Z" }),
    ];
    for (const stored of cases) {
      for (const notice of r2UsageNotices(stored, now)) {
        expect(notice.text).not.toMatch(/R2|Cron|無料枠/);
      }
    }
  });

  it("古い記録で使用量も多ければ、両方を知らせる", () => {
    const old = snapshot({ checkedAt: "2026-12-01T00:00:00.000Z" });
    expect(r2UsageNotices(old, now)).toHaveLength(2);
  });
});
