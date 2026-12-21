import { defineMiddleware } from "void";
import { getUser } from "void/auth";

export default defineMiddleware(async (c, next) => {
  if (!getUser()) return c.text("Cloudflare Access でログインしてから開いてください。", 401);
  await next();
});
