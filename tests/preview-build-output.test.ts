import { describe, expect, it } from "vite-plus/test";
import { previewWorkerConfig } from "../scripts/preview-build-output";

const built = {
  name: "card-manager",
  compatibilityDate: "2026-02-24",
  compatibilityFlags: ["nodejs_als"],
  assets: { notFoundHandling: "none", runWorkerFirst: ["/**"] },
  domains: ["cards.example.com"],
  triggers: [{ type: "scheduled", schedule: "7 * * * *" }],
  observability: { enabled: true, logs: { enabled: true, invocationLogs: true } },
  workersDev: false,
  previewUrls: true,
  env: {
    DB: { type: "d1", name: "production-db", id: "production-db" },
    KV: { type: "kv", id: "production-kv" },
    STORAGE: { type: "r2", name: "production-bucket" },
    AI: { type: "ai" },
    ASSETS: { type: "assets" },
    R2_WARN_RATIO: { type: "text", value: "0.8" },
  },
  manifest: { type: "complete", mainModule: "index.js", modules: {} },
};

const resources = {
  databaseName: "card-manager-pr-1",
  databaseId: "pr-db",
  kvId: "pr-kv",
  bucketName: "card-manager-pr-1",
};

describe("previewWorkerConfig", () => {
  it("ログ・トレースの設定とAI・静的ファイル・変数は、ビルドしたまま残す", () => {
    const preview = previewWorkerConfig(built, resources);
    const { AI, ASSETS, R2_WARN_RATIO } = built.env;
    expect(preview).toMatchObject({
      observability: built.observability,
      manifest: built.manifest,
      env: { AI, ASSETS, R2_WARN_RATIO },
    });
  });

  it("D1・KV・R2はPR用のリソースに向け、本番のIDを含めない", () => {
    const preview = previewWorkerConfig(built, resources);
    expect(preview.env).toMatchObject({
      DB: { type: "d1", name: "card-manager-pr-1", id: "pr-db" },
      KV: { type: "kv", id: "pr-kv" },
      STORAGE: { type: "r2", name: "card-manager-pr-1" },
    });
    expect(JSON.stringify(preview)).not.toMatch(/production-(db|kv|bucket)/);
  });

  it("本番のカスタムドメインを含めない", () => {
    expect(previewWorkerConfig(built, resources)).not.toHaveProperty("domains");
  });

  it("cfはCronのあるビルドをPreviewに出せないので、Cronを外す", () => {
    expect(previewWorkerConfig(built, resources)).not.toHaveProperty("triggers");
  });

  it("Previewでの扱いを決めていないbindingが増えたら、黙って本番と共有せずに失敗する", () => {
    const env = { ...built.env, QUEUE_JOBS: { type: "queue", name: "production-queue" } };
    expect(() => previewWorkerConfig({ ...built, env }, resources)).toThrow("env.QUEUE_JOBS");
  });

  it("Previewでの扱いを決めていない設定が増えたら失敗する", () => {
    expect(() => previewWorkerConfig({ ...built, tailConsumers: [] }, resources)).toThrow(
      "tailConsumers",
    );
  });

  it("D1やKVが複数になったら、PR用のリソースを1つずつしか作らないので失敗する", () => {
    const env = { ...built.env, CACHE: { type: "kv", id: "x" } };
    expect(() => previewWorkerConfig({ ...built, env }, resources)).toThrow("kv");
  });
});
