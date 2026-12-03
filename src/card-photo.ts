import { CARD_IMAGE_MAX_EDGE } from "./card-ocr";
import {
  croppedSize,
  detectCardQuad,
  fullQuad,
  grayscale,
  scaleQuad,
  warpQuad,
  type Pixels,
  type Quad,
  type Size,
} from "./card-crop";

const SOURCE_MAX_EDGE = 1600;

const DETECTION_MAX_EDGE = 240;

export type CardPhoto = {
  url: string;
  size: Size;
  detected: Quad | null;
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

function fit(size: Size, maxEdge: number): Size {
  const scale = Math.min(1, maxEdge / Math.max(size.width, size.height));
  return {
    width: Math.max(1, Math.round(size.width * scale)),
    height: Math.max(1, Math.round(size.height * scale)),
  };
}

export async function loadCardPhoto(file: File): Promise<CardPhoto> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  const size = fit({ width: bitmap.width, height: bitmap.height }, SOURCE_MAX_EDGE);
  const source = canvasOf(size);
  source.context.drawImage(bitmap, 0, 0, size.width, size.height);
  bitmap.close();

  const small = fit(size, DETECTION_MAX_EDGE);
  const detection = canvasOf(small);
  detection.context.drawImage(source.canvas, 0, 0, small.width, small.height);
  const quad = detectCardQuad(
    grayscale(detection.context.getImageData(0, 0, small.width, small.height)),
    small.width,
    small.height,
  );

  return {
    url: source.canvas.toDataURL("image/jpeg", 0.85),
    size,
    detected: quad ? scaleQuad(quad, size.width / small.width) : null,
    pixels: source.context.getImageData(0, 0, size.width, size.height),
  };
}

export function initialQuad(photo: Pick<CardPhoto, "detected" | "size">): Quad {
  return photo.detected ?? fullQuad(photo.size);
}

export async function autoCropCard(file: File): Promise<{ photo: CardPhoto; image: string }> {
  const photo = await loadCardPhoto(file);
  return { photo, image: cropCardPhoto(photo, initialQuad(photo)) };
}

export function cropCardPhoto(photo: CardPhoto, quad: Quad): string {
  const size = croppedSize(quad, CARD_IMAGE_MAX_EDGE);
  const warped = warpQuad(photo.pixels, quad, size);
  const { canvas, context } = canvasOf(size);
  context.putImageData(new ImageData(warped.data, size.width, size.height), 0, 0);
  return canvas.toDataURL("image/jpeg", 0.85);
}
