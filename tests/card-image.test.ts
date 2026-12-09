import { describe, expect, it } from "vite-plus/test";
import {
  CARD_IMAGE_DELETION,
  CARD_IMAGE_MAX_BYTES,
  cardImageObjectKey,
  cardImageUrl,
  decodeCardImage,
  newCardImageObjectKey,
} from "../src/card-image";
import { editContactInputSchema, newContactInputSchema } from "../src/schemas";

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

const contact = {
  name: "山田 花子",
  affiliation: "",
  memo: "",
  tags: "",
  eventIds: [],
  socialLinks: [],
};

describe.each([
  ["newContactInputSchema", newContactInputSchema],
  ["editContactInputSchema", editContactInputSchema],
])("%s の名刺画像", (_name, schema) => {
  it("読み込めない画像には、利用者に見せる理由を返す", () => {
    const result = schema.safeParse({ ...contact, cardImage: "data:image/jpeg;base64,AAAA" });
    expect(result.error?.issues[0]?.message).toBe("名刺の画像を読み込めませんでした");
  });
});

describe("newContactInputSchema", () => {
  it("名刺画像が空なら、画像なしで登録する", () => {
    expect(newContactInputSchema.parse({ ...contact, cardImage: "" }).cardImage).toBeNull();
  });

  it("名刺画像があれば、バイト列にして受け取る", () => {
    expect(newContactInputSchema.parse({ ...contact, cardImage: jpeg }).cardImage).toBeInstanceOf(
      Uint8Array,
    );
  });
});

describe("editContactInputSchema", () => {
  const cardImage = (value: string) =>
    editContactInputSchema.parse({ ...contact, cardImage: value }).cardImage;

  it("名刺画像が空なら、登録済みの画像を変えない", () => {
    expect(cardImage("")).toBeNull();
  });

  it("新しい名刺画像があれば、バイト列にして受け取る", () => {
    expect(cardImage(jpeg)).toBeInstanceOf(Uint8Array);
  });

  it("画像の削除は、画像を変えない指定と区別して受け取る", () => {
    expect(cardImage(CARD_IMAGE_DELETION)).toBe(CARD_IMAGE_DELETION);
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
