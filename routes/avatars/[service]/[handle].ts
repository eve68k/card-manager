import { defineHandler } from "void";
import { getAvatar } from "../../../src/avatar";

// ページのローダーで取得せず別ルートにしているのは、外部への取得待ちで詳細ページの表示を遅らせないため
export const GET = defineHandler(async (c) => {
  const service = c.req.param("service") ?? "";
  const handle = c.req.param("handle") ?? "";
  const result = await getAvatar(c.env.KV, service, handle);

  // Access 配下の応答なので、共有キャッシュには載せずブラウザだけに持たせる
  switch (result.kind) {
    case "found":
      c.header("Cache-Control", "private, max-age=86400");
      c.header("Content-Type", result.avatar.contentType);
      c.header("X-Content-Type-Options", "nosniff");
      return c.body(result.avatar.body);
    case "missing":
      c.header("Cache-Control", "private, max-age=3600");
      return c.body(null, 404);
    case "error":
      // ブラウザに失敗を覚えさせると、取得元が回復しても再読み込みで表示されなくなる
      console.warn(`avatar fetch failed: ${service}/${handle}: ${result.reason}`);
      c.header("Cache-Control", "no-store");
      return c.text(`avatar fetch failed: ${result.reason}`, 502);
  }
});
