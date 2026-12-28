import type { CardReading } from "#features/card-image";

const READING_TIME_MS = 1200;

export const SAMPLE_CARD_READING: CardReading = {
  name: "見本 太郎",
  affiliation: "見本株式会社 開発部 エンジニア",
  corners: null,
};

export async function readSampleCard(): Promise<CardReading> {
  await new Promise((read) => setTimeout(read, READING_TIME_MS));
  return SAMPLE_CARD_READING;
}
