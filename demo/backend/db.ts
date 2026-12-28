import initSqlJs from "sql.js";
import sqlWasmUrl from "sql.js/dist/sql-wasm.wasm?url";
import { createDb } from "void/db";
import { browserFiles } from "./browser-files.ts";
import { browserD1, type BrowserD1 } from "./d1.ts";

export * from "void/db";

const DATABASE_FILE = "d1";
const SCHEMA_FILE = "schema";

const migrations = import.meta.glob<string>("../../db/migrations/*.sql", {
  eager: true,
  query: "?raw",
  import: "default",
});
const migrationFiles = Object.keys(migrations).sort();
const schema = migrationFiles.at(-1) ?? "";

let database: BrowserD1;
export let db: ReturnType<typeof createDb>;

export async function openDatabase(): Promise<{ needsSeed: boolean }> {
  const files = await browserFiles();
  const sql = await initSqlJs({ locateFile: () => sqlWasmUrl });
  const saved = (await files.get(SCHEMA_FILE)) === schema ? await files.get(DATABASE_FILE) : null;
  const restored = saved instanceof Uint8Array;
  database = browserD1(new sql.Database(restored ? saved : null));
  if (!restored) {
    await files.clear();
    for (const file of migrationFiles) database.exec(migrations[file] ?? "");
  }
  db = createDb(database.binding);
  return { needsSeed: !restored };
}

export async function saveDatabase(): Promise<void> {
  const files = await browserFiles();
  await files.put(DATABASE_FILE, database.export());
  await files.put(SCHEMA_FILE, schema);
}
