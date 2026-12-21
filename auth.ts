import { defineAuth } from "void/auth";
import { cloudflareAccess } from "void/auth/cloudflare-access";

const UNCONFIGURED_ACCESS = { teamDomain: "http://localhost", audience: "unconfigured" };

function configured(value: unknown, fallback: string): string {
  return typeof value === "string" && value !== "" ? value : fallback;
}

export default defineAuth(({ defaults, env }) => ({
  ...defaults,
  plugins: [
    cloudflareAccess({
      teamDomain: configured(env.ACCESS_TEAM_DOMAIN, UNCONFIGURED_ACCESS.teamDomain),
      audience: configured(env.ACCESS_AUD, UNCONFIGURED_ACCESS.audience).split(","),
      devUser: { email: "dev@example.com", name: "開発ユーザー" },
    }),
  ],
}));
