import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";

const LOCK = "void.lock.json";

type Lock = { resolved?: Record<string, unknown> };

function bindingEntries(lock: Lock): Set<string> {
  const entries = new Set<string>();
  for (const [field, value] of Object.entries(lock.resolved ?? {})) {
    if (!Array.isArray(value)) continue;
    for (const entry of value) {
      entries.add(`${field}: ${JSON.stringify(entry)}`);
    }
  }
  return entries;
}

export function githubErrorAnnotation(title: string, message: string): string {
  const escape = (value: string) =>
    value.replaceAll("%", "%25").replaceAll("\r", "%0D").replaceAll("\n", "%0A");
  const escapedTitle = escape(title).replaceAll(":", "%3A").replaceAll(",", "%2C");
  return `::error title=${escapedTitle}::${escape(message)}`;
}

export function entriesMissingFromCommittedLock(committed: Lock, current: Lock): string[] {
  const before = bindingEntries(committed);
  return [...bindingEntries(current)].filter((key) => !before.has(key));
}

export function lockDriftMessage(missing: string[]): string {
  const lines = [
    `${LOCK} が、コミットされている内容から変わりました。`,
    "void がリソースを作成・採用して ID を書いたか、void.config.ts の変更が lock に反映されていません。",
    "",
    "直し方:",
  ];
  if (missing.length > 0) {
    lines.push(
      "1. 次のエントリを void.config.ts の cloudflare に書き足す (Cloudflare 上のリソースは作成済みなので、ID をそのまま使う)",
      ...missing.map((entry) => `   ${entry}`),
      "2. pnpm build を実行して void.lock.json を作り直す",
      "3. void.config.ts と void.lock.json をコミットして PR を出す",
    );
  } else {
    lines.push(
      "1. pnpm build を実行して void.lock.json を作り直す",
      "2. void.lock.json をコミットして PR を出す",
    );
  }
  return lines.join("\n");
}

function main(): void {
  const diff = spawnSync("git", ["diff", "--exit-code", "--", LOCK], { encoding: "utf8" });
  if (diff.status === 0) {
    console.log(`ok   ${LOCK} はコミットされている内容と同じです`);
    return;
  }
  const committed = JSON.parse(execFileSync("git", ["show", `HEAD:${LOCK}`], { encoding: "utf8" }));
  const current = JSON.parse(readFileSync(LOCK, "utf8"));
  const message = lockDriftMessage(entriesMissingFromCommittedLock(committed, current));
  console.log(githubErrorAnnotation(`${LOCK} が変わりました`, message));
  console.error(`${message}\n\n差分:\n${diff.stdout.trimEnd()}`);
  process.exitCode = 1;
}

if (import.meta.main) main();
