import * as schema from "@schema";
import { db } from "void/db";
import { withRuntimeEnv } from "void/_env";
import { createContact } from "#features/contacts/server";
import { createEvent } from "#features/events/server";
import seedForDevelopment from "../db/seed.ts";
import type { Bindings } from "./bindings/index.ts";
import { drawCardPicture } from "./card-picture.ts";

async function addPeopleForDemo() {
  const frontend = await createEvent({
    name: "Frontend Night Vol.8",
    date: "2026-09-18",
    endDate: null,
    place: "大阪",
  });
  const cloud = await createEvent({
    name: "クラウド勉強会 #15",
    date: "2026-12-05",
    endDate: null,
    place: "オンライン",
  });
  const people = [
    {
      name: "高橋 美咲",
      affiliation: "サンプルデザイン合同会社 デザイナー",
      memo: "デザインシステムの運用の話が参考になった。名刺の角が丸い。",
      tags: "デザイン, フロントエンド",
      eventIds: [frontend],
      socialLinks: [{ service: "website" as const, handle: "https://example.com/misaki" }],
      accent: "#d9467a",
    },
    {
      name: "伊藤 健",
      affiliation: "架空ソフト株式会社 フロントエンドエンジニア",
      memo: "懇親会で隣の席だった。猫を2匹飼っている。",
      tags: "フロントエンド, React",
      eventIds: [frontend, cloud],
      socialLinks: [],
      accent: null,
    },
    {
      name: "中村 さくら",
      affiliation: "株式会社エグザンプル クラウド基盤部 マネージャー",
      memo: "コスト削減の発表をしていた人。\n採用中とのこと。資料をもらう約束をした。",
      tags: "SRE, クラウド",
      eventIds: [cloud],
      socialLinks: [{ service: "website" as const, handle: "https://example.com/sakura" }],
      accent: "#4f46e5",
    },
  ];
  for (const { accent, ...person } of people) {
    const cardImage = accent ? await drawCardPicture({ ...person, accent }) : null;
    await createContact({ ...person, cardImage });
  }
}

export async function seedDemo(bindings: Bindings) {
  await withRuntimeEnv(bindings.env, async () => {
    await seedForDevelopment({ db, schema } as never);
    await addPeopleForDemo();
  });
  await bindings.save();
}
