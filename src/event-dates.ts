import { formatDate } from "#shared/format.ts";

export type EventSchedule = { date: string | null; endDate: string | null };

export function formatDateRange({ date, endDate }: EventSchedule): string {
  if (date === null) return "";
  if (endDate === null || endDate <= date) return formatDate(date);
  const end = date.slice(0, 4) === endDate.slice(0, 4) ? endDate.slice(5) : endDate;
  return `${formatDate(date)}〜${formatDate(end)}`;
}
