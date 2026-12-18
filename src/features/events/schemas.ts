import { z } from "zod";

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function blankToNull(value: string): string | null {
  return value === "" ? null : value;
}

const optionalDateInput = z
  .string()
  .trim()
  .refine((v) => v === "" || DATE_PATTERN.test(v), "日付の形式が正しくありません")
  .transform(blankToNull);

export const eventInputSchema = z
  .object({
    name: z.string().trim().min(1, "イベント名を入力してください").max(200),
    date: optionalDateInput,
    endDate: optionalDateInput,
    place: z.string().trim().max(200),
  })
  .superRefine(({ date, endDate }, ctx) => {
    if (endDate === null) return;
    if (date === null) {
      ctx.addIssue({ code: "custom", path: ["endDate"], message: "開始日を入力してください" });
    } else if (endDate < date) {
      ctx.addIssue({
        code: "custom",
        path: ["endDate"],
        message: "終了日は開始日以降にしてください",
      });
    }
  })
  .transform((input) => ({
    ...input,
    endDate: input.endDate === input.date ? null : input.endDate,
  }));

export type EventInput = z.infer<typeof eventInputSchema>;
