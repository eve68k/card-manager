import { execFileSync } from "node:child_process";
import { resolve } from "node:path";

export const REPOSITORY = "eve68k/card-manager";
export const AUTOMATION_NAME = "card-manager: Agent ラベルの Issue を実装する";
export const AUTOMATION_SCHEDULE = "*/10 * * * *";

export const REQUEST_LABEL = {
  name: "Agent",
  color: "5319e7",
  description: "エージェントが担当する",
};

export const STATE_LABELS = {
  working: { name: "agent:working", color: "fbca04", description: "エージェントが作業中" },
  "needs-input": {
    name: "agent:needs-input",
    color: "d93f0b",
    description: "エージェントがオーナーの回答を待っている。回答したらこのラベルを外す",
  },
  "pr-open": { name: "agent:pr-open", color: "0e8a16", description: "エージェントが PR を出した" },
} as const;

export type AgentState = keyof typeof STATE_LABELS;
export type Issue = { number: number; createdAt: string; labels: { name: string }[] };

export function isAgentState(value: string): value is AgentState {
  return Object.hasOwn(STATE_LABELS, value);
}

export function pendingSearchQuery(): string {
  return [
    `label:${REQUEST_LABEL.name}`,
    ...Object.values(STATE_LABELS).map(({ name }) => `-label:${name}`),
  ].join(" ");
}

export function oldestPendingIssue(issues: readonly Issue[]): number | null {
  const stateLabels = new Set<string>(Object.values(STATE_LABELS).map(({ name }) => name));
  const pending = [...issues]
    .filter(({ labels }) => labels.some(({ name }) => name === REQUEST_LABEL.name))
    .filter(({ labels }) => !labels.some(({ name }) => stateLabels.has(name)))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.number - b.number);
  return pending[0]?.number ?? null;
}

export function labelChange(state: AgentState): string[] {
  return Object.entries(STATE_LABELS).flatMap(([key, { name }]) =>
    key === state ? ["--add-label", name] : ["--remove-label", name],
  );
}

function shellQuote(value: string): string {
  return `'${value.replaceAll("'", `'\\''`)}'`;
}

export function precheckCommand(): string {
  const list = [
    "gh issue list",
    `--repo ${REPOSITORY}`,
    "--state open",
    `--search ${shellQuote(pendingSearchQuery())}`,
    "--json number",
    `--jq length`,
  ].join(" ");
  return `test "$(${list})" -gt 0`;
}

export const AUTOMATION_PROMPT = [
  `${REPOSITORY} の Issue のうち、${REQUEST_LABEL.name} ラベルが付いて未着手のものを1つ実装し、PR を出す。`,
  "",
  "1. `pnpm install` を実行する",
  "2. `pnpm agent:claim` で Issue を1つ取る。番号が出なければ、何もせずに終える",
  "3. `.claude/skills/ship/` の ship スキルの手順で、その Issue を PR まで進める。マージはしない",
  "4. 受け入れ条件があいまいで判断が必要なら、Issue に選択肢を挙げて質問をコメントし、`pnpm agent:mark <番号> needs-input` を実行して終える",
  "5. PR を出したら、Issue に PR の URL をコメントし、`pnpm agent:mark <番号> pr-open` を実行する",
].join("\n");

export function automationArgs(repositoryRoot: string): string[] {
  return [
    "--name",
    AUTOMATION_NAME,
    "--trigger",
    AUTOMATION_SCHEDULE,
    "--precheck",
    precheckCommand(),
    "--prompt",
    AUTOMATION_PROMPT,
    "--provider",
    "claude",
    "--repo",
    `path:${repositoryRoot}`,
    "--workspace-mode",
    "new-per-run",
    "--base-branch",
    "origin/main",
  ];
}

function run(command: string, args: string[]): string {
  return execFileSync(command, args, { encoding: "utf8" }).trim();
}

function claim(): void {
  const issues = JSON.parse(
    run("gh", [
      "issue",
      "list",
      "--repo",
      REPOSITORY,
      "--state",
      "open",
      "--label",
      REQUEST_LABEL.name,
      "--json",
      "number,createdAt,labels",
      "--limit",
      "100",
    ]),
  ) as Issue[];
  const issue = oldestPendingIssue(issues);
  if (issue === null) {
    console.error("未着手の Issue はありません");
    process.exitCode = 1;
    return;
  }
  run("gh", ["issue", "edit", String(issue), "--repo", REPOSITORY, ...labelChange("working")]);
  const branch = run("git", ["branch", "--show-current"]);
  run("gh", [
    "issue",
    "comment",
    String(issue),
    "--repo",
    REPOSITORY,
    "--body",
    `エージェントが着手しました (ブランチ: \`${branch}\`)`,
  ]);
  console.log(issue);
}

function mark(issue: string | undefined, state: string | undefined): void {
  if (!issue || !/^\d+$/.test(issue) || !state || !isAgentState(state)) {
    throw new Error(`使い方: pnpm agent:mark <Issue番号> <${Object.keys(STATE_LABELS).join("|")}>`);
  }
  run("gh", ["issue", "edit", issue, "--repo", REPOSITORY, ...labelChange(state)]);
}

function setup(): void {
  for (const { name, color, description } of [REQUEST_LABEL, ...Object.values(STATE_LABELS)]) {
    run("gh", [
      "label",
      "create",
      name,
      "--repo",
      REPOSITORY,
      "--color",
      color,
      "--description",
      description,
      "--force",
    ]);
  }
  const { result } = JSON.parse(run("orca", ["automations", "list", "--json"])) as {
    result: { automations: { name: string }[] };
  };
  if (result.automations.some(({ name }) => name === AUTOMATION_NAME)) {
    throw new Error(
      `「${AUTOMATION_NAME}」はすでにあります。作り直すなら orca automations remove で消してから実行してください`,
    );
  }
  console.log(
    run("orca", ["automations", "create", ...automationArgs(resolve(".")), "--enabled", "--json"]),
  );
}

function main(): void {
  const [command, ...args] = process.argv.slice(2);
  switch (command) {
    case "claim":
      return claim();
    case "mark":
      return mark(args[0], args[1]);
    case "setup":
      return setup();
    default:
      throw new Error("使い方: node scripts/agent-issues.ts <claim|mark|setup>");
  }
}

if (import.meta.main) main();
