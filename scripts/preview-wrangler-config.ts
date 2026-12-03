import { readFileSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";

type Binding = { binding: string; [key: string]: unknown };
type WranglerConfig = Record<string, unknown> & {
  d1_databases?: Binding[];
  kv_namespaces?: Binding[];
  r2_buckets?: Binding[];
};

export type PreviewResources = {
  databaseName: string;
  databaseId: string;
  kvId: string;
  bucketName: string;
  migrationsDir: string;
};

const IGNORED_BY_PREVIEW = new Set([
  "name",
  "account_id",
  "workers_dev",
  "preview_urls",
  "compatibility_date",
  "compatibility_flags",
  "main",
  "assets",
  "no_bundle",
  "rules",
]);

const COPIED_TO_PREVIEW = new Set(["observability", "ai", "vars"]);

const REPLACED_FOR_PREVIEW = new Set(["d1_databases", "kv_namespaces", "r2_buckets"]);

const PRODUCTION_ONLY = new Set(["routes", "triggers"]);

export function unsupportedKeys(config: WranglerConfig): string[] {
  return Object.keys(config).filter(
    (key) =>
      !IGNORED_BY_PREVIEW.has(key) &&
      !COPIED_TO_PREVIEW.has(key) &&
      !REPLACED_FOR_PREVIEW.has(key) &&
      !PRODUCTION_ONLY.has(key),
  );
}

function singleBinding(bindings: Binding[] | undefined, field: string): Binding {
  if (bindings?.length !== 1) {
    throw new Error(`${field} は1件だけを想定しています (実際: ${bindings?.length ?? 0} 件)`);
  }
  return bindings[0];
}

export function previewWranglerConfig(
  config: WranglerConfig,
  resources: PreviewResources,
): WranglerConfig {
  const unsupported = unsupportedKeys(config);
  if (unsupported.length > 0) {
    throw new Error(
      `Preview での扱いが決まっていない設定があります: ${unsupported.join(", ")}\n` +
        "scripts/preview-wrangler-config.ts で、Preview に写すか、PR 用のリソースに置き換えるかを決めてください。",
    );
  }
  const db = singleBinding(config.d1_databases, "d1_databases");
  const kv = singleBinding(config.kv_namespaces, "kv_namespaces");
  const d1_databases = [
    {
      ...db,
      database_name: resources.databaseName,
      database_id: resources.databaseId,
      migrations_dir: resources.migrationsDir,
    },
  ];
  const kv_namespaces = [{ ...kv, id: resources.kvId }];
  const r2 = singleBinding(config.r2_buckets, "r2_buckets");
  const r2_buckets = [{ ...r2, bucket_name: resources.bucketName }];
  const copied = Object.fromEntries(
    Object.entries(config).filter(([key]) => COPIED_TO_PREVIEW.has(key)),
  );
  const withoutProductionOnly = Object.fromEntries(
    Object.entries(config).filter(([key]) => !PRODUCTION_ONLY.has(key)),
  );
  return {
    ...withoutProductionOnly,
    d1_databases,
    kv_namespaces,
    r2_buckets,
    previews: { ...copied, d1_databases, kv_namespaces, r2_buckets },
  };
}

function main(): void {
  const { values } = parseArgs({
    options: {
      input: { type: "string" },
      output: { type: "string" },
      "database-name": { type: "string" },
      "database-id": { type: "string" },
      "kv-id": { type: "string" },
      "bucket-name": { type: "string" },
      "migrations-dir": { type: "string" },
    },
  });
  const required = (name: keyof typeof values): string => {
    const value = values[name];
    if (!value) throw new Error(`--${name} を指定してください`);
    return value;
  };
  const config = JSON.parse(readFileSync(required("input"), "utf8")) as WranglerConfig;
  const preview = previewWranglerConfig(config, {
    databaseName: required("database-name"),
    databaseId: required("database-id"),
    kvId: required("kv-id"),
    bucketName: required("bucket-name"),
    migrationsDir: required("migrations-dir"),
  });
  writeFileSync(required("output"), `${JSON.stringify(preview, null, 2)}\n`);
}

if (import.meta.main) main();
