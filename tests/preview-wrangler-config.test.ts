import { describe, expect, it } from "vite-plus/test";
import { previewWranglerConfig } from "../scripts/preview-wrangler-config";

const built = {
  name: "card-manager",
  account_id: "account",
  routes: [{ pattern: "card-man.cloud-ae.dev", custom_domain: true }],
  workers_dev: false,
  preview_urls: true,
  compatibility_date: "2026-02-24",
  compatibility_flags: ["nodejs_als"],
  main: "index.js",
  no_bundle: true,
  rules: [],
  assets: { binding: "ASSETS", directory: "../client" },
  observability: { enabled: true, logs: { enabled: true, invocation_logs: true } },
  ai: { binding: "AI" },
  vars: { R2_WARN_RATIO: "0.8" },
  triggers: { crons: ["7 * * * *"] },
  d1_databases: [
    {
      binding: "DB",
      database_name: "card-manager-db",
      database_id: "production-db",
      migrations_dir: "./db/migrations",
    },
  ],
  kv_namespaces: [{ binding: "KV", id: "production-kv" }],
  r2_buckets: [{ binding: "STORAGE", bucket_name: "production-bucket" }],
};

const resources = {
  databaseName: "card-manager-pr-1",
  databaseId: "pr-db",
  kvId: "pr-kv",
  bucketName: "card-manager-pr-1",
  migrationsDir: "/work/db/migrations",
};

describe("previewWranglerConfig", () => {
  it("Previewは本番の設定を引き継がないので、ログ・トレースとAIをpreviewsにも書く", () => {
    const preview = previewWranglerConfig(built, resources);
    expect(preview.previews).toMatchObject({
      observability: built.observability,
      ai: { binding: "AI" },
      vars: built.vars,
    });
  });

  it("previewsのD1・KV・R2はPR用のリソースに向け、本番のIDを含めない", () => {
    const { previews } = previewWranglerConfig(built, resources);
    expect(previews).toMatchObject({
      d1_databases: [
        {
          binding: "DB",
          database_name: "card-manager-pr-1",
          database_id: "pr-db",
          migrations_dir: "/work/db/migrations",
        },
      ],
      kv_namespaces: [{ binding: "KV", id: "pr-kv" }],
      r2_buckets: [{ binding: "STORAGE", bucket_name: "card-manager-pr-1" }],
    });
    expect(JSON.stringify(previews)).not.toMatch(/production-(db|kv|bucket)/);
  });

  it("マイグレーションがPR用のD1に当たるよう、トップレベルのD1・KV・R2もPR用のリソースに置き換える", () => {
    const preview = previewWranglerConfig(built, resources);
    expect(JSON.stringify(preview)).not.toMatch(/production-(db|kv|bucket)/);
    expect(preview.d1_databases).toMatchObject([{ database_id: "pr-db" }]);
    expect(preview.kv_namespaces).toEqual([{ binding: "KV", id: "pr-kv" }]);
  });

  it("本番のカスタムドメインを含めない", () => {
    expect(previewWranglerConfig(built, resources)).not.toHaveProperty("routes");
  });

  it("本番のKVに使用量を書くCronをPreviewでは動かさない", () => {
    const preview = previewWranglerConfig(built, resources);
    expect(preview).not.toHaveProperty("triggers");
    expect(preview.previews).not.toHaveProperty("triggers");
  });

  it("Previewでの扱いを決めていない設定が増えたら、黙って本番と共有せずに失敗する", () => {
    expect(() =>
      previewWranglerConfig(
        { ...built, queues: { producers: [{ binding: "QUEUE_JOBS", queue: "prod" }] } },
        resources,
      ),
    ).toThrow("queues");
  });

  it("D1やKVが複数になったら、PR用のリソースを1つずつしか作らないので失敗する", () => {
    expect(() =>
      previewWranglerConfig(
        { ...built, kv_namespaces: [...built.kv_namespaces, { binding: "CACHE", id: "x" }] },
        resources,
      ),
    ).toThrow("kv_namespaces");
  });
});
