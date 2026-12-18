import { describe, expect, it } from "vite-plus/test";
import { CARD_IMAGE_DELETION } from "#features/card-image/server";
import { contactInputSchema, editContactInputSchema, newContactInputSchema } from "../src/schemas";

const validContact = {
  name: " 山田 花子 ",
  affiliation: "",
  memo: "",
  tags: "",
  eventIds: [1],
  socialLinks: [{ service: "x", handle: "@hanako" }],
};

describe("contactInputSchema", () => {
  it("正しい入力を受け付け、名前の前後の空白を取り除く", () => {
    const result = contactInputSchema.parse(validContact);
    expect(result.name).toBe("山田 花子");
  });

  it("空白だけの名前は受け付けない", () => {
    expect(contactInputSchema.safeParse({ ...validContact, name: "   " }).success).toBe(false);
  });

  it("対応していないSNSサービスは受け付けない", () => {
    const input = { ...validContact, socialLinks: [{ service: "myspace", handle: "a" }] };
    expect(contactInputSchema.safeParse(input).success).toBe(false);
  });
});

function jpegDataUrl(bytes: number[]) {
  return `data:image/jpeg;base64,${btoa(String.fromCharCode(...bytes))}`;
}

const jpeg = jpegDataUrl([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);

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
