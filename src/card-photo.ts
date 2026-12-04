import { CARD_IMAGE_MAX_EDGE } from "./card-ocr";
import { croppedSize, scaleQuad, warpQuad, type Pixels, type Quad, type Size } from "./card-crop";
import { refineCardQuad } from "./card-edge";

export type CardPhoto = {
  url: string;
  size: Size;
  pixels: Pixels;
};

function canvasOf(size: Size) {
  const canvas = document.createElement("canvas");
  canvas.width = size.width;
  canvas.height = size.height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("canvas 2d context is unavailable");
  return { canvas, context };
}

export async function loadCardPhoto(file: File): Promise<CardPhoto> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  const scale = Math.min(1, CARD_IMAGE_MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  const size = {
    width: Math.max(1, Math.round(bitmap.width * scale)),
    height: Math.max(1, Math.round(bitmap.height * scale)),
  };
  const { canvas, context } = canvasOf(size);
  context.drawImage(bitmap, 0, 0, size.width, size.height);
  bitmap.close();
  return {
    url: canvas.toDataURL("image/jpeg", 0.85),
    size,
    pixels: context.getImageData(0, 0, size.width, size.height),
  };
}

export function cropCardPhoto(photo: CardPhoto, quad: Quad): string {
  const size = croppedSize(quad, CARD_IMAGE_MAX_EDGE);
  const warped = warpQuad(photo.pixels, quad, size);
  const { canvas, context } = canvasOf(size);
  context.putImageData(new ImageData(warped.data, size.width, size.height), 0, 0);
  return canvas.toDataURL("image/jpeg", 0.85);
}

export function fitCardCorners(photo: CardPhoto, corners: Quad): Quad {
  return refineCardQuad(photo.pixels, scaleQuad(corners, photo.size));
}
