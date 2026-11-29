import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { extname } from "node:path";
import { Parser } from "yaml";

const SQL_ALLOWED_DIRECTIVES = ["-- void:allow-destructive", "--> statement-breakpoint"];

function lineAt(source: string, offset: number): number {
  return source.slice(0, offset).split("\n").length;
}

function yamlCommentOffsets(source: string): number[] {
  const offsets: number[] = [];
  const visit = (value: unknown): void => {
    if (Array.isArray(value)) {
      value.forEach(visit);
      return;
    }
    if (typeof value !== "object" || value === null) return;
    const token = value as { type?: unknown; offset?: unknown };
    if (token.type === "comment" && typeof token.offset === "number") offsets.push(token.offset);
    Object.values(value).forEach(visit);
  };
  for (const token of new Parser().parse(source)) visit(token);
  return offsets;
}

function blockCommentOffsets(source: string, lineCommentMarker: string | null): number[] {
  const offsets: number[] = [];
  let quote: string | null = null;
  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    if (quote !== null) {
      if (char === "\\") i++;
      else if (char === quote) quote = null;
      continue;
    }
    if (char === '"' || char === "'" || char === "`") {
      quote = char;
      continue;
    }
    if (source.startsWith("/*", i)) {
      offsets.push(i);
      const end = source.indexOf("*/", i + 2);
      i = end === -1 ? source.length : end + 1;
      continue;
    }
    if (lineCommentMarker !== null && source.startsWith(lineCommentMarker, i)) {
      offsets.push(i);
      const end = source.indexOf("\n", i);
      i = end === -1 ? source.length : end;
    }
  }
  return offsets;
}

function blankOut(source: string, fragment: string): string {
  return source.replaceAll(fragment, " ".repeat(fragment.length));
}

export function commentLines(file: string, source: string): number[] {
  switch (extname(file)) {
    case ".yml":
    case ".yaml":
      return yamlCommentOffsets(source).map((offset) => lineAt(source, offset));
    case ".css":
      return blockCommentOffsets(source, null).map((offset) => lineAt(source, offset));
    case ".sql": {
      const withoutDirectives = SQL_ALLOWED_DIRECTIVES.reduce(blankOut, source);
      return blockCommentOffsets(withoutDirectives, "--").map((offset) => lineAt(source, offset));
    }
    default:
      return [];
  }
}

function repositoryFiles(): string[] {
  return execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard", "-z"], {
    encoding: "utf8",
  })
    .split("\0")
    .filter((file) => file !== "" && existsSync(file));
}

function main(): void {
  const findings = repositoryFiles().flatMap((file) =>
    commentLines(file, readFileSync(file, "utf8")).map((line) => `${file}:${line}`),
  );
  if (findings.length === 0) return;
  console.error(
    [
      "コメントは禁止です。意図は名前 (YAML ならステップの name) やテストで表し、変更の理由はコミットメッセージに書いてください。",
      ...findings,
    ].join("\n"),
  );
  process.exitCode = 1;
}

if (import.meta.main) main();
