import { describe, expect, it } from "vite-plus/test";
import { contactInputSchema, eventInputSchema } from "../src/schemas";

const validContact = {
  name: " 山田 花子 ",
  affiliation: "",
  memo: "",
  tags: "",
  eventIds: [1],
  socialLinks: [{ service: "x", handle: "@hanako" }],
};

describe("contactInputSchema", () => {
  it("正しい入力を受け付け、名前の前後の空白を取り除く", () => {
    const result = contactInputSchema.parse(validContact);
    expect(result.name).toBe("山田 花子");
  });

  it("空白だけの名前は受け付けない", () => {
    expect(contactInputSchema.safeParse({ ...validContact, name: "   " }).success).toBe(false);
  });

  it("対応していないSNSサービスは受け付けない", () => {
    const input = { ...validContact, socialLinks: [{ service: "myspace", handle: "a" }] };
    expect(contactInputSchema.safeParse(input).success).toBe(false);
  });
});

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
