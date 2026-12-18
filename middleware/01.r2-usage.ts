import { defineMiddleware } from "void";
import type { R2UsageNotice } from "#features/storage-usage";
import { loadR2UsageNotices } from "#features/storage-usage/server";

declare module "void" {
  interface CloudContextVariables {
    shared: { r2Notices: R2UsageNotice[] };
  }
}

const NON_PAGE_PREFIXES = ["/api/", "/avatars/", "/card-images/", "/__void"];

export default defineMiddleware(async (c, next) => {
  if (!NON_PAGE_PREFIXES.some((prefix) => c.req.path.startsWith(prefix))) {
    c.set("shared", { r2Notices: await loadR2UsageNotices() });
  }
  await next();
});
