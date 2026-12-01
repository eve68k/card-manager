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
  },
  cloudflare: {
    name: "card-manager",
    account_id: "26f8a373d52d06677bba9537fd885e72",
    routes: [{ pattern: "card-man.cloud-ae.dev", custom_domain: true }],
    workers_dev: false,
    preview_urls: true,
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
