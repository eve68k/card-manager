import { z } from "zod";

export const CARD_IMAGE_CONTENT_TYPE = "image/jpeg";

const CARD_IMAGE_DATA_URL_PREFIX = `data:${CARD_IMAGE_CONTENT_TYPE};base64,`;

export const CARD_IMAGE_MAX_BYTES = 1_500_000;

export const CARD_IMAGE_CACHE_CONTROL = "private, max-age=31536000, immutable";

const CARD_IMAGE_PREFIX = "card-images";

const OBJECT_FILE_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$/;

const JPEG_MAGIC = [0xff, 0xd8, 0xff];

export function decodeCardImage(dataUrl: string): Uint8Array | null {
  if (!dataUrl.startsWith(CARD_IMAGE_DATA_URL_PREFIX)) return null;
  const base64 = dataUrl.slice(CARD_IMAGE_DATA_URL_PREFIX.length);
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(base64) || base64.length % 4 !== 0) return null;
  const binary = atob(base64);
  if (binary.length > CARD_IMAGE_MAX_BYTES) return null;
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  if (!JPEG_MAGIC.every((byte, index) => bytes[index] === byte)) return null;
  return bytes;
}

export const CARD_IMAGE_UNREADABLE_MESSAGE = "名刺の画像を読み込めませんでした";

export const cardImageSchema = z
  .string()
  .max(CARD_IMAGE_DATA_URL_PREFIX.length + Math.ceil(CARD_IMAGE_MAX_BYTES / 3) * 4)
  .transform((value, ctx) => {
    const bytes = decodeCardImage(value);
    if (!bytes) {
      ctx.addIssue({ code: "custom", message: CARD_IMAGE_UNREADABLE_MESSAGE });
      return z.NEVER;
    }
    return bytes;
  });

export const CARD_IMAGE_DELETION = "delete";

export function newCardImageObjectKey(uuid: string = crypto.randomUUID()): string {
  return `${CARD_IMAGE_PREFIX}/${uuid}.jpg`;
}

export function cardImageObjectKey(file: string): string | null {
  return OBJECT_FILE_PATTERN.test(file) ? `${CARD_IMAGE_PREFIX}/${file}` : null;
}

export function cardImageUrl(objectKey: string): string {
  return `/${objectKey}`;
}
