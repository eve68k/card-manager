import { defineEnv, string } from "void/env";

export default defineEnv({
  CLOUDFLARE_ANALYTICS_API_TOKEN: string().optional(),
});
