import { CARD_IMAGE_MAX_EDGE, parseCardOcrResponse } from "./card-ocr";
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

export const readCardWithServer: ReadCard = async (file) => {
  const image = await shrinkToJpeg(file);
  const response = await fetch("/api/card-ocr", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ image }),
  });
  if (!response.ok) throw new Error(`card ocr failed: ${response.status}`);
  const fields = parseCardOcrResponse(await response.json());
  if (!fields) throw new Error("card ocr returned no fields");
  return fields;
};
