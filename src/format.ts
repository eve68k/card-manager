export function formatDate(isoDate: string | null): string {
  return isoDate ? isoDate.replaceAll("-", "/") : "";
}

const JAPAN_CALENDAR = new Intl.DateTimeFormat("ja-JP", {
  timeZone: "Asia/Tokyo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function isoDateInJapan(instant: Date): string {
  const parts = Object.fromEntries(
    JAPAN_CALENDAR.formatToParts(instant).map((part) => [part.type, part.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}`;
}
