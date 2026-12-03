import { describe, expect, it } from "vite-plus/test";
import {
  actionClass,
  DEFAULT_R2_USAGE_THRESHOLDS,
  R2_FREE_TIER,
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
    level: "block",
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

  it("同じ月にblockと記録されていれば保存を止める", () => {
    expect(uploadsBlocked(snapshot(), now)).toBe(true);
  });

  it("okやwarnでは保存を止めない", () => {
    expect(uploadsBlocked(snapshot({ level: "ok" }), now)).toBe(false);
    expect(uploadsBlocked(snapshot({ level: "warn" }), now)).toBe(false);
  });

  it("記録が無い・壊れているときは保存を止めない", () => {
    expect(uploadsBlocked(null, now)).toBe(false);
    expect(uploadsBlocked({ level: "block" }, now)).toBe(false);
  });

  it("操作数で止めた記録は、月が替われば無料枠が戻るので止めない", () => {
    expect(uploadsBlocked(snapshot(), new Date("2027-01-01T00:00:00Z"))).toBe(false);
  });

  it("ストレージで止めた記録は、月が替わっても容量は減らないので止めたままにする", () => {
    const full = snapshot({ usage: { ...empty, storageBytes: R2_FREE_TIER.storageBytes } });
    expect(uploadsBlocked(full, new Date("2027-01-01T00:00:00Z"))).toBe(true);
  });
});
