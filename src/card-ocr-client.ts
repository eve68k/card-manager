import type { Quad } from "./card-crop";
import { cornerAnswerResponseSchema, type CornerAnswer } from "./card-corners";
import { parseCardOcrResponse, type CardReading } from "./card-ocr";
import { CardOcrFailure, cardOcrFailureFromStatus } from "./card-ocr-failure";
import type { ReadCard } from "./components/CardOcrPanel";

async function postImage(path: string, image: string, send: typeof fetch): Promise<unknown> {
  let response: Response;
  try {
    response = await send(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ image }),
    });
  } catch (cause) {
    throw new CardOcrFailure("network", { cause });
  }
  if (response.redirected) throw new CardOcrFailure("session");
  if (!response.ok) throw new CardOcrFailure(cardOcrFailureFromStatus(response.status));
  try {
    return await response.json();
  } catch (cause) {
    throw new CardOcrFailure("service", { cause });
  }
}

export async function requestCardCorners(
  mosaic: string,
  send: typeof fetch = fetch,
): Promise<CornerAnswer> {
  const parsed = cornerAnswerResponseSchema.safeParse(
    await postImage("/api/card-corners", mosaic, send),
  );
  if (!parsed.success) throw new CardOcrFailure("unreadable");
  return parsed.data.corners;
}

export async function requestCardOcr(
  image: string,
  send: typeof fetch = fetch,
): Promise<CardReading> {
  const body = await postImage("/api/card-ocr", image, send);
  const reading = parseCardOcrResponse(body, 1);
  if (!reading) throw new CardOcrFailure("unreadable");
  return reading;
}

export type PreparedCard = { image: string; located: (corners: Quad | null) => Promise<void> };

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
      void prepared.located(null);
      throw error;
    }
    void prepared.located(reading.corners);
    return { name: reading.name, affiliation: reading.affiliation };
  };
}
