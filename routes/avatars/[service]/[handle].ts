import { defineHandler } from "void";
import { AVATAR_CACHE_CONTROL, getAvatar } from "#features/contacts/server";

export const GET = defineHandler(async (c) => {
  const service = c.req.param("service") ?? "";
  const handle = c.req.param("handle") ?? "";
  const result = await getAvatar(c.env.KV, service, handle);
  c.header("Cache-Control", AVATAR_CACHE_CONTROL[result.kind]);

  switch (result.kind) {
    case "found":
      c.header("Content-Type", result.avatar.contentType);
      c.header("X-Content-Type-Options", "nosniff");
      return c.body(result.avatar.body);
    case "not-found":
      return c.body(null, 404);
    case "temporary-failure":
      console.error(result.error);
      return c.text(`avatar fetch failed: ${result.error.reason}`, 502);
  }
});
