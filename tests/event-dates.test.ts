import { describe, expect, it } from "vite-plus/test";
import { formatDateRange } from "../src/event-dates";

describe("formatDateRange", () => {
  it("1日だけのイベントは日付だけを表示する", () => {
    expect(formatDateRange({ date: "2026-11-08", endDate: null })).toBe("2026/11/08");
  });

  it("同じ年の期間は終了日の年を省く", () => {
    expect(formatDateRange({ date: "2026-10-12", endDate: "2026-10-14" })).toBe(
      "2026/10/12〜10/14",
    );
  });

  it("年をまたぐ期間は終了日の年も表示する", () => {
    expect(formatDateRange({ date: "2026-12-31", endDate: "2027-01-01" })).toBe(
      "2026/12/31〜2027/01/01",
    );
  });

  it("日付のないイベントは何も表示しない", () => {
    expect(formatDateRange({ date: null, endDate: null })).toBe("");
  });
});
