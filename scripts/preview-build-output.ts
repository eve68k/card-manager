import { readFileSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";

type Binding = { type: string; [key: string]: unknown };
type WorkerConfig = Record<string, unknown> & { env?: Record<string, Binding> };

export type PreviewResources = {
  databaseName: string;
  databaseId: string;
  kvId: string;
  bucketName: string;
};

const KEPT_IN_PREVIEW = new Set([
  "name",
  "compatibilityDate",
  "compatibilityFlags",
  "assets",
  "observability",
  "workersDev",
  "previewUrls",
  "env",
  "manifest",
]);

const PRODUCTION_ONLY = new Set(["domains", "triggers"]);

const BINDINGS_KEPT_IN_PREVIEW = new Set(["ai", "assets", "text"]);

function unsupportedSettings(config: WorkerConfig, replaced: Record<string, unknown>): string[] {
  const keys = Object.keys(config).filter(
    (key) => !KEPT_IN_PREVIEW.has(key) && !PRODUCTION_ONLY.has(key),
  );
  const bindings = Object.entries(config.env ?? {})
    .filter(([, { type }]) => !BINDINGS_KEPT_IN_PREVIEW.has(type) && !Object.hasOwn(replaced, type))
    .map(([name, { type }]) => `env.${name} (${type})`);
  return [...keys, ...bindings];
}

export function previewWorkerConfig(
  config: WorkerConfig,
  resources: PreviewResources,
): WorkerConfig {
  const replaced: Record<string, Record<string, string>> = {
    d1: { name: resources.databaseName, id: resources.databaseId },
    kv: { id: resources.kvId },
    r2: { name: resources.bucketName },
  };
  const unsupported = unsupportedSettings(config, replaced);
  if (unsupported.length > 0) {
    throw new Error(
      `Preview での扱いが決まっていない設定があります: ${unsupported.join(", ")}\n` +
        "scripts/preview-build-output.ts で、Preview に残すか、PR 用のリソースに置き換えるかを決めてください。",
    );
  }
  const bindings = Object.entries(config.env ?? {});
  for (const type of Object.keys(replaced)) {
    const count = bindings.filter(([, binding]) => binding.type === type).length;
    if (count !== 1) {
      throw new Error(`${type} の binding は1件だけを想定しています (実際: ${count} 件)`);
    }
  }
  const kept = Object.entries(config).filter(([key]) => !PRODUCTION_ONLY.has(key));
  return {
    ...Object.fromEntries(kept),
    env: Object.fromEntries(
      bindings.map(([name, binding]) => [name, { ...binding, ...replaced[binding.type] }]),
    ),
  };
}

function main(): void {
  const { values } = parseArgs({
    options: {
      "worker-config": { type: "string" },
      "database-name": { type: "string" },
      "database-id": { type: "string" },
      "kv-id": { type: "string" },
      "bucket-name": { type: "string" },
    },
  });
  const required = (name: keyof typeof values): string => {
    const value = values[name];
    if (!value) throw new Error(`--${name} を指定してください`);
    return value;
  };
  const path = required("worker-config");
  const config = JSON.parse(readFileSync(path, "utf8")) as WorkerConfig;
  const preview = previewWorkerConfig(config, {
    databaseName: required("database-name"),
    databaseId: required("database-id"),
    kvId: required("kv-id"),
    bucketName: required("bucket-name"),
  });
  writeFileSync(path, JSON.stringify(preview));
}

if (import.meta.main) main();
