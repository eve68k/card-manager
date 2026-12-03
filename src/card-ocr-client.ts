import { CARD_IMAGE_MAX_EDGE, parseCardOcrResponse, type CardFields } from "./card-ocr";
import { CardOcrFailure, cardOcrFailureFromStatus } from "./card-ocr-failure";
import type { ReadCard } from "./components/CardOcrPanel";

async function shrinkToJpeg(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  const scale = Math.min(1, CARD_IMAGE_MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL("image/jpeg", 0.85);
}

export async function requestCardOcr(
  image: string,
  send: typeof fetch = fetch,
): Promise<CardFields> {
  let response: Response;
  try {
    response = await send("/api/card-ocr", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ image }),
    });
  } catch (cause) {
    throw new CardOcrFailure("network", { cause });
  }
  if (response.redirected) throw new CardOcrFailure("session");
  if (!response.ok) throw new CardOcrFailure(cardOcrFailureFromStatus(response.status));
  let body: unknown;
  try {
    body = await response.json();
  } catch (cause) {
    throw new CardOcrFailure("service", { cause });
  }
  const fields = parseCardOcrResponse(body);
  if (!fields) throw new CardOcrFailure("unreadable");
  return fields;
}

export const readCardWithServer: ReadCard = async (file) => {
  let image: string;
  try {
    image = await shrinkToJpeg(file);
  } catch (cause) {
    throw new CardOcrFailure("image", { cause });
  }
  return requestCardOcr(image);
};
