import { parseCardOcrResponse, type CardFields } from "./card-ocr";
import { CardOcrFailure, cardOcrFailureFromStatus } from "./card-ocr-failure";
import type { ReadCard } from "./components/CardOcrPanel";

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

export function readCardWithServer(
  prepare: (file: File) => Promise<string>,
  send: typeof fetch = fetch,
): ReadCard {
  return async (file) => {
    let image: string;
    try {
      image = await prepare(file);
    } catch (cause) {
      throw new CardOcrFailure("image", { cause });
    }
    return requestCardOcr(image, send);
  };
}
