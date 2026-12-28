import { defineHandler } from "void";
import { storage } from "#backend/storage";
import {
  CARD_IMAGE_CACHE_CONTROL,
  CARD_IMAGE_CONTENT_TYPE,
  cardImageObjectKey,
} from "#features/card-image/server";

export const GET = defineHandler(async (c) => {
  const key = cardImageObjectKey(c.req.param("file") ?? "");
  if (!key) return c.body(null, 404);
  const object = await storage.get(key);
  if (!object) return c.body(null, 404);
  c.header("Content-Type", CARD_IMAGE_CONTENT_TYPE);
  c.header("Cache-Control", CARD_IMAGE_CACHE_CONTROL);
  c.header("ETag", object.httpEtag);
  c.header("X-Content-Type-Options", "nosniff");
  return c.body(object.body);
});
