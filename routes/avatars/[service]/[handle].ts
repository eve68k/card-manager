import { defineHandler } from "void";
import { getAvatar } from "../../../src/avatar";

// ページのローダーで取得せず別ルートにしているのは、外部への取得待ちで詳細ページの表示を遅らせないため
export const GET = defineHandler(async (c) => {
  const avatar = await getAvatar(
    c.env.KV,
    c.req.param("service") ?? "",
    c.req.param("handle") ?? "",
  );
  // Access 配下の応答なので、共有キャッシュには載せずブラウザだけに持たせる
  c.header("Cache-Control", "private, max-age=86400");
  if (!avatar) return c.body(null, 404);

  c.header("Content-Type", avatar.contentType);
  c.header("X-Content-Type-Options", "nosniff");
  return c.body(avatar.body);
});
