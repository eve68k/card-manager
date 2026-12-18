import type { Quad } from "./card-crop";
import { parseCardOcrResponse, type CardReading } from "./card-ocr";
import { CardOcrFailure, cardOcrFailureFromStatus } from "./card-ocr-failure";
import type { ReadCard } from "./CardOcrPanel/CardOcrPanel";

export async function requestCardOcr(
  image: string,
  send: typeof fetch = fetch,
): Promise<CardReading> {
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
  const reading = parseCardOcrResponse(body, 1);
  if (!reading) throw new CardOcrFailure("unreadable");
  return reading;
}

export type PreparedCard = { image: string; located: (corners: Quad | null) => void };

export function readCardWithServer(
  prepare: (file: File) => Promise<PreparedCard>,
  send: typeof fetch = fetch,
): ReadCard {
  return async (file) => {
    let prepared: PreparedCard;
    try {
      prepared = await prepare(file);
    } catch (cause) {
      throw new CardOcrFailure("image", { cause });
    }
    let reading: CardReading;
    try {
      reading = await requestCardOcr(prepared.image, send);
    } catch (error) {
      prepared.located(null);
      throw error;
    }
    prepared.located(reading.corners);
    return { name: reading.name, affiliation: reading.affiliation };
  };
}
