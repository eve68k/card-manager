import { defineConfig } from "void/config";

export default defineConfig({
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
      CLOUDFLARE_ACCOUNT_ID: "26f8a373d52d06677bba9537fd885e72",
      R2_WARN_RATIO: "0.8",
      R2_BLOCK_RATIO: "0.95",
    },
  },
  cloudflare: {
    name: "card-manager",
    account_id: "26f8a373d52d06677bba9537fd885e72",
    routes: [{ pattern: "card-man.cloud-ae.dev", custom_domain: true }],
    workers_dev: false,
    preview_urls: true,
    d1_databases: [
      {
        binding: "DB",
        database_name: "card-manager-db",
        database_id: "f97f0517-e3f5-435b-8dea-307a19cda3b6",
        migrations_dir: "./db/migrations",
      },
    ],
    kv_namespaces: [{ binding: "KV", id: "37a0349cdb074148a9d55b2ab59c0266" }],
    r2_buckets: [{ binding: "STORAGE", bucket_name: "card-manager-card-images" }],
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
