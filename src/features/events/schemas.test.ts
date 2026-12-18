import { describe, expect, it } from "vite-plus/test";
import { eventInputSchema } from "./schemas";

describe("eventInputSchema", () => {
  it("空の日付は日付なしとして扱う", () => {
    expect(
      eventInputSchema.parse({ name: "Meetup", date: "", endDate: "", place: "" }).date,
    ).toBeNull();
  });

  it("YYYY-MM-DD形式の日付はそのまま保持する", () => {
    expect(
      eventInputSchema.parse({ name: "Meetup", date: "2026-11-27", endDate: "", place: "" }).date,
    ).toBe("2026-11-27");
  });

  it("それ以外の形式の日付は受け付けない", () => {
    expect(
      eventInputSchema.safeParse({ name: "Meetup", date: "2026/11/27", endDate: "", place: "" })
        .success,
    ).toBe(false);
  });

  const event = (date: string, endDate: string) =>
    eventInputSchema.safeParse({ name: "CNDW", date, endDate, place: "" });

  it("開始日から終了日までの期間を保持する", () => {
    const result = event("2026-11-27", "2026-11-28");
    expect(result.success && [result.data.date, result.data.endDate]).toEqual([
      "2026-11-27",
      "2026-11-28",
    ]);
  });

  it("終了日が開始日と同じなら1日だけのイベントとして扱う", () => {
    const result = event("2026-11-27", "2026-11-27");
    expect(result.success && result.data.endDate).toBeNull();
  });

  it("終了日が開始日より前なら受け付けない", () => {
    expect(event("2026-11-27", "2026-11-26").success).toBe(false);
  });

  it("開始日がないまま終了日だけを指定することはできない", () => {
    expect(event("", "2026-11-27").success).toBe(false);
  });
});
