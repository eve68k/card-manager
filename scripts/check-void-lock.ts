import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";

const LOCK = "void.lock.json";

type Lock = { resolved?: Record<string, unknown> };

export type Baseline = { kind: "commit" } | { kind: "build"; path: string };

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

export function entriesMissingFromBaseline(baseline: Lock, current: Lock): string[] {
  const before = bindingEntries(baseline);
  return [...bindingEntries(current)].filter((key) => !before.has(key));
}

export function lockDriftMessage(missing: string[], baseline: Baseline): string {
  const lines =
    baseline.kind === "commit"
      ? [
          `${LOCK} が、コミットされている内容から変わりました。`,
          "void.config.ts の変更が lock に反映されていないか、void が void.config.ts に無いリソースを足しました。",
        ]
      : [
          `void deploy が ${LOCK} に、void.config.ts に無いリソースを書きました。`,
          "void が Cloudflare 上でリソースを作成・採用しています。次の deploy でも同じことが起きます。",
        ];
  lines.push("", "直し方:");
  if (missing.length > 0) {
    lines.push(
      "1. 次のエントリを void.config.ts の cloudflare に書き足す。ID などアカウント固有の値は直接書かず、環境変数で受け取り、GitHub Secrets から渡す",
      ...missing.map((entry) => `   ${entry}`),
      "2. 環境変数を設定せずに pnpm build を実行して void.lock.json を作り直す",
      "3. void.config.ts と void.lock.json をコミットして PR を出す",
    );
  } else {
    lines.push(
      "1. 環境変数を設定せずに pnpm build を実行して void.lock.json を作り直す",
      "2. void.lock.json をコミットして PR を出す",
    );
  }
  return lines.join("\n");
}

function readBaseline(baseline: Baseline): Lock {
  if (baseline.kind === "build") return JSON.parse(readFileSync(baseline.path, "utf8"));
  return JSON.parse(execFileSync("git", ["show", `HEAD:${LOCK}`], { encoding: "utf8" }));
}

function diffArgs(baseline: Baseline): string[] {
  if (baseline.kind === "build") return ["diff", "--no-index", "--exit-code", baseline.path, LOCK];
  return ["diff", "--exit-code", "--", LOCK];
}

function main(): void {
  const { values } = parseArgs({ options: { "built-before-deploy": { type: "string" } } });
  const builtBeforeDeploy = values["built-before-deploy"];
  const baseline: Baseline = builtBeforeDeploy
    ? { kind: "build", path: builtBeforeDeploy }
    : { kind: "commit" };
  const diff = spawnSync("git", diffArgs(baseline), { encoding: "utf8" });
  if (diff.status === 0) {
    console.log(
      baseline.kind === "commit"
        ? `ok   ${LOCK} はコミットされている内容と同じです`
        : `ok   void deploy は ${LOCK} を変えていません`,
    );
    return;
  }
  const current = JSON.parse(readFileSync(LOCK, "utf8"));
  const missing = entriesMissingFromBaseline(readBaseline(baseline), current);
  const message = lockDriftMessage(missing, baseline);
  console.log(githubErrorAnnotation(`${LOCK} が変わりました`, message));
  console.error(`${message}\n\n差分:\n${diff.stdout.trimEnd()}`);
  process.exitCode = 1;
}

if (import.meta.main) main();
