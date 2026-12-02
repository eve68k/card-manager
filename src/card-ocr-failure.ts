export const CARD_OCR_FAILURE_MESSAGES = {
  image: "写真を処理できませんでした。もう一度撮り直すか、名前と所属を手で入力してください。",
  unreadable: "文字を読み取れませんでした。明るい場所で、名刺全体が写るように撮り直してください。",
  network: "通信できませんでした。電波の良い場所で、もう一度撮ってください。",
  session: "ログインの有効期限が切れました。ページを再読み込みしてから、もう一度撮ってください。",
  busy: "読み取りが混み合っています。少し時間をおいてから、もう一度撮ってください。",
  service: "読み取りサービスにつながりませんでした。しばらくしてからお試しください。",
} as const;

export type CardOcrFailureKind = keyof typeof CARD_OCR_FAILURE_MESSAGES;

export class CardOcrFailure extends Error {
  constructor(
    readonly kind: CardOcrFailureKind,
    options?: ErrorOptions,
  ) {
    super(`card ocr failed: ${kind}`, options);
  }
}

export function cardOcrFailureKind(error: unknown): CardOcrFailureKind {
  return error instanceof CardOcrFailure ? error.kind : "service";
}

export function cardOcrFailureFromStatus(status: number): CardOcrFailureKind {
  if (status === 401 || status === 403) return "session";
  if (status === 400 || status === 413) return "image";
  if (status === 422) return "unreadable";
  if (status === 429) return "busy";
  return "service";
}
