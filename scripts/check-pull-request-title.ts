const CONVENTIONAL_TYPES = [
  "feat",
  "fix",
  "refactor",
  "perf",
  "test",
  "docs",
  "ci",
  "build",
  "chore",
  "revert",
];
const CONVENTIONAL_TITLE = new RegExp(`^(${CONVENTIONAL_TYPES.join("|")})(\\([^)]+\\))?!?: \\S`);
const JAPANESE = /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u;

export function pullRequestTitleProblems(title: string): string[] {
  const problems: string[] = [];
  if (!CONVENTIONAL_TITLE.test(title)) {
    problems.push(
      `「<type>: 要約」の形にしてください。type は ${CONVENTIONAL_TYPES.join(", ")} のいずれかです`,
    );
  }
  if (!JAPANESE.test(title)) problems.push("要約は日本語で書いてください");
  return problems;
}

function main(): void {
  const title = process.env.PR_TITLE ?? "";
  const problems = pullRequestTitleProblems(title);
  if (problems.length === 0) return;
  console.error(
    [`PR のタイトルは squash merge のコミットメッセージになります: ${title}`, ...problems].join(
      "\n",
    ),
  );
  process.exitCode = 1;
}

if (import.meta.main) main();
