import { defineConfig } from "void/config";

type DeployEnv = Record<string, string | undefined>;

const LOCAL_WORKER_NAME = "local";
const VOID_LOCAL_D1_ID = "local";
const VOID_LOCAL_KV_ID = "local";
const VOID_LOCAL_R2_BUCKET_NAME = "default";

function customDomain(domain: string | undefined) {
  if (!domain) return { workers_dev: true };
  return { routes: [{ pattern: domain, custom_domain: true }], workers_dev: false };
}

export function cardManagerConfig(env: DeployEnv) {
  return defineConfig({
    routing: {
      typedRoutes: true,
    },
    head: {
      titleTemplate: "%s | 名刺管理",
      htmlAttrs: { lang: "ja" },
      meta: [
        { charset: "utf-8" },
        { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" },
      ],
    },
    worker: {
      compatibility_date: "2026-02-24",
      vars: {
        ...(env.CLOUDFLARE_ACCOUNT_ID ? { CLOUDFLARE_ACCOUNT_ID: env.CLOUDFLARE_ACCOUNT_ID } : {}),
        ...(env.ACCESS_TEAM_DOMAIN ? { ACCESS_TEAM_DOMAIN: env.ACCESS_TEAM_DOMAIN } : {}),
        ...(env.ACCESS_AUD ? { ACCESS_AUD: env.ACCESS_AUD } : {}),
        R2_WARN_RATIO: "0.8",
        R2_BLOCK_RATIO: "0.95",
      },
    },
    cloudflare: {
      name: env.CLOUDFLARE_WORKER_NAME || LOCAL_WORKER_NAME,
      ...(env.CLOUDFLARE_ACCOUNT_ID ? { account_id: env.CLOUDFLARE_ACCOUNT_ID } : {}),
      ...customDomain(env.CLOUDFLARE_CUSTOM_DOMAIN),
      preview_urls: true,
      d1_databases: [
        {
          binding: "DB",
          database_name: "card-manager-db",
          database_id: env.CLOUDFLARE_D1_DATABASE_ID || VOID_LOCAL_D1_ID,
          migrations_dir: "./db/migrations",
        },
      ],
      kv_namespaces: [{ binding: "KV", id: env.CLOUDFLARE_KV_NAMESPACE_ID || VOID_LOCAL_KV_ID }],
      r2_buckets: [
        {
          binding: "STORAGE",
          bucket_name: env.CLOUDFLARE_R2_BUCKET_NAME || VOID_LOCAL_R2_BUCKET_NAME,
        },
      ],
      observability: {
        enabled: true,
        head_sampling_rate: 1,
        redact_query_string: true,
        logs: { enabled: true, invocation_logs: true, head_sampling_rate: 1 },
        traces: { enabled: true, head_sampling_rate: 1 },
        issues: { enabled: true },
      },
    },
  });
}

export default cardManagerConfig(process.env);
