import { describe, expect, it } from "vite-plus/test";
import {
  CARD_IMAGE_MAX_BYTES,
  cardImageObjectKey,
  cardImageUrl,
  decodeCardImage,
  newCardImageObjectKey,
} from "./card-image";

function jpegDataUrl(bytes: number[]) {
  return `data:image/jpeg;base64,${btoa(String.fromCharCode(...bytes))}`;
}

const jpeg = jpegDataUrl([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);

describe("decodeCardImage", () => {
  it("JPEGのdata URLをバイト列に戻す", () => {
    expect([...(decodeCardImage(jpeg) ?? [])]).toEqual([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
  });

  it("中身がJPEGでなければ、Content-Typeを偽っていても受け付けない", () => {
    expect(decodeCardImage(jpegDataUrl([0x3c, 0x73, 0x76, 0x67]))).toBeNull();
  });

  it("JPEG以外の形式は受け付けない", () => {
    expect(decodeCardImage(jpeg.replace("image/jpeg", "image/png"))).toBeNull();
  });

  it("上限を超える大きさの画像は受け付けない", () => {
    const tooLarge = new Array<number>(CARD_IMAGE_MAX_BYTES + 1).fill(0);
    tooLarge.splice(0, 3, 0xff, 0xd8, 0xff);
    const base64 = Buffer.from(tooLarge).toString("base64");
    expect(decodeCardImage(`data:image/jpeg;base64,${base64}`)).toBeNull();
  });
});

describe("名刺画像の保存先のキー", () => {
  const uuid = "123e4567-e89b-42d3-a456-426614174000";

  it("差し替えたときに古い画像がキャッシュから出ないよう、保存するたびに別のキーにする", () => {
    expect(newCardImageObjectKey(uuid)).toBe(`card-images/${uuid}.jpg`);
    expect(newCardImageObjectKey()).not.toBe(newCardImageObjectKey());
  });

  it("URLのファイル名から、保存したときと同じキーを組み立てる", () => {
    const key = newCardImageObjectKey(uuid);
    expect(cardImageUrl(key)).toBe(`/card-images/${uuid}.jpg`);
    expect(cardImageObjectKey(`${uuid}.jpg`)).toBe(key);
  });

  it("名刺画像として保存した形でないファイル名からは、R2のキーを作らない", () => {
    expect(cardImageObjectKey("../avatars/x.jpg")).toBeNull();
    expect(cardImageObjectKey(`${uuid}.png`)).toBeNull();
  });
});
