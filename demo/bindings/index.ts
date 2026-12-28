import initSqlJs from "sql.js";
import sqlWasmUrl from "sql.js/dist/sql-wasm.wasm?url";
import { browserD1 } from "./d1.ts";
import { openBrowserFiles } from "./browser-files.ts";
import { kvReportingUnusedStorage } from "./kv.ts";
import { browserR2 } from "./r2.ts";

const DATABASE_FILE = "d1";
const SCHEMA_FILE = "schema";

const migrations = import.meta.glob<string>("../../db/migrations/*.sql", {
  eager: true,
  query: "?raw",
  import: "default",
});

export async function openBindings() {
  const migrationFiles = Object.keys(migrations).sort();
  const schema = migrationFiles.at(-1) ?? "";
  const [files, sql] = await Promise.all([
    openBrowserFiles(),
    initSqlJs({ locateFile: () => sqlWasmUrl }),
  ]);
  const saved = (await files.get(SCHEMA_FILE)) === schema ? await files.get(DATABASE_FILE) : null;
  const restored = saved instanceof Uint8Array;
  const database = browserD1(new sql.Database(restored ? saved : null));
  if (!restored) {
    await files.clear();
    for (const file of migrationFiles) database.exec(migrations[file] ?? "");
  }

  return {
    env: { DB: database.binding, STORAGE: browserR2(files), KV: kvReportingUnusedStorage() },
    needsSeed: !restored,
    async save() {
      await files.put(DATABASE_FILE, database.export());
      await files.put(SCHEMA_FILE, schema);
    },
    clear: () => files.clear(),
  };
}

export type Bindings = Awaited<ReturnType<typeof openBindings>>;
