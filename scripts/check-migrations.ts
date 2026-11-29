import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";

const MIGRATIONS_DIR = "db/migrations";
const JOURNAL = join(MIGRATIONS_DIR, "meta/_journal.json");

function snapshot(dir: string): Map<string, string> {
  const files = new Map<string, string>();
  for (const entry of readdirSync(dir, { withFileTypes: true, recursive: true })) {
    if (!entry.isFile()) continue;
    const path = join(entry.parentPath, entry.name);
    files.set(path, readFileSync(path, "utf8"));
  }
  return files;
}

export function changedFiles(before: Map<string, string>, after: Map<string, string>): string[] {
  return [...after].filter(([path, content]) => before.get(path) !== content).map(([path]) => path);
}

export function migrationsMissingFromJournal(sqlFiles: string[], journalTags: string[]): string[] {
  const tags = new Set(journalTags);
  return sqlFiles.filter((file) => !tags.has(basename(file, ".sql")));
}

function journalTags(): string[] {
  const journal = JSON.parse(readFileSync(JOURNAL, "utf8")) as { entries: { tag: string }[] };
  return journal.entries.map((entry) => entry.tag);
}

function voidDb(command: "generate" | "migrate"): void {
  execFileSync("pnpm", ["exec", "void", "db", command], { stdio: ["ignore", "pipe", "inherit"] });
}

function main(): void {
  const problems: string[] = [];

  const handWritten = migrationsMissingFromJournal(
    readdirSync(MIGRATIONS_DIR).filter((file) => file.endsWith(".sql")),
    journalTags(),
  );
  if (handWritten.length > 0) {
    problems.push(
      `マイグレーションを手で書かないでください。db/schema.ts を変更し、pnpm exec void db generate で生成してください: ${handWritten.join(", ")}`,
    );
  }

  const before = snapshot(MIGRATIONS_DIR);
  voidDb("generate");
  const generated = changedFiles(before, snapshot(MIGRATIONS_DIR));
  if (generated.length > 0) {
    problems.push(
      `db/schema.ts に対応するマイグレーションがなかったため、void db generate が生成しました。内容を確かめてから、もう一度 pnpm verify を実行してください: ${generated.join(", ")}`,
    );
  } else {
    voidDb("migrate");
  }

  if (problems.length === 0) return;
  console.error(problems.join("\n"));
  process.exitCode = 1;
}

if (import.meta.main) main();
