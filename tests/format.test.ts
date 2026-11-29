import { describe, expect, it } from "vite-plus/test";
import { formatDate, isoDateInJapan } from "../src/format";

describe("formatDate", () => {
  it("YYYY-MM-DDをYYYY/MM/DDで表示する", () => {
    expect(formatDate("2026-01-02")).toBe("2026/01/02");
  });

  it("実行環境のタイムゾーンによらず日付を変えない", () => {
    expect(formatDate("2026-12-31")).toBe("2026/12/31");
  });

  it("日付がなければ空文字を返す", () => {
    expect(formatDate(null)).toBe("");
  });
});

describe("isoDateInJapan", () => {
  it("UTCではまだ前日の時刻でも、日本の日付を返す", () => {
    expect(isoDateInJapan(new Date("2026-11-30T15:30:00Z"))).toBe("2026-12-01");
  });

  it("date inputの値に使えるYYYY-MM-DD形式で返す", () => {
    expect(isoDateInJapan(new Date("2026-01-05T00:00:00+09:00"))).toBe("2026-01-05");
  });
});
