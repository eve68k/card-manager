import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

export const LABELS_FILE = ".github/labels.json";

export type Label = { name: string; color: string; description: string };
export type DesiredLabel = Label & { previousNames: string[] };

export type LabelOperation =
  | { kind: "create"; label: Label }
  | { kind: "update"; currentName: string; label: Label }
  | { kind: "delete"; name: string };

function sameName(a: string, b: string): boolean {
  return a.toLowerCase() === b.toLowerCase();
}

function differs(current: Label, desired: Label): boolean {
  return (
    current.name !== desired.name ||
    current.color.toLowerCase() !== desired.color.toLowerCase() ||
    (current.description ?? "") !== desired.description
  );
}

export function planLabelSync(desired: DesiredLabel[], current: Label[]): LabelOperation[] {
  const claimed = new Set<string>();
  const operations: LabelOperation[] = [];

  for (const { previousNames, ...label } of desired) {
    const match =
      current.find((c) => sameName(c.name, label.name)) ??
      current.find((c) => previousNames.some((previous) => sameName(c.name, previous)));
    if (!match) {
      operations.push({ kind: "create", label });
      continue;
    }
    claimed.add(match.name);
    if (differs(match, label)) operations.push({ kind: "update", currentName: match.name, label });
  }

  for (const { name } of current) {
    if (!claimed.has(name)) operations.push({ kind: "delete", name });
  }
  return operations;
}

export function readDesiredLabels(path = LABELS_FILE): DesiredLabel[] {
  return JSON.parse(readFileSync(path, "utf8")) as DesiredLabel[];
}

function gh(args: string[]): string {
  return execFileSync("gh", args, { encoding: "utf8" });
}

function currentLabels(repo: string): Label[] {
  return JSON.parse(gh(["api", `repos/${repo}/labels`, "--paginate", "--slurp"]))
    .flat()
    .map(({ name, color, description }: Label) => ({
      name,
      color,
      description: description ?? "",
    }));
}

function describe(operation: LabelOperation): string {
  switch (operation.kind) {
    case "create":
      return `create ${operation.label.name}`;
    case "update":
      return operation.currentName === operation.label.name
        ? `update ${operation.label.name}`
        : `rename ${operation.currentName} -> ${operation.label.name}`;
    case "delete":
      return `delete ${operation.name}`;
  }
}

function apply(repo: string, operation: LabelOperation): void {
  switch (operation.kind) {
    case "create":
      gh([
        "api",
        `repos/${repo}/labels`,
        "-f",
        `name=${operation.label.name}`,
        "-f",
        `color=${operation.label.color}`,
        "-f",
        `description=${operation.label.description}`,
      ]);
      return;
    case "update":
      gh([
        "api",
        "-X",
        "PATCH",
        `repos/${repo}/labels/${encodeURIComponent(operation.currentName)}`,
        "-f",
        `new_name=${operation.label.name}`,
        "-f",
        `color=${operation.label.color}`,
        "-f",
        `description=${operation.label.description}`,
      ]);
      return;
    case "delete":
      gh(["api", "-X", "DELETE", `repos/${repo}/labels/${encodeURIComponent(operation.name)}`]);
  }
}

function main(): void {
  const dryRun = process.argv.includes("--dry-run");
  const repo =
    process.env.GITHUB_REPOSITORY ??
    gh(["repo", "view", "--json", "nameWithOwner", "--jq", ".nameWithOwner"]).trim();
  const operations = planLabelSync(readDesiredLabels(), currentLabels(repo));
  if (operations.length === 0) console.log("labels are up to date");
  for (const operation of operations) {
    console.log(`${dryRun ? "[dry-run] " : ""}${describe(operation)}`);
    if (!dryRun) apply(repo, operation);
  }
}

if (import.meta.main) main();
