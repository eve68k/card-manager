import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const MAX_CONSECUTIVE_BLOCKS = 3;
const BLOCKING_EXIT_CODE = 2;

function git(args: string[], env: NodeJS.ProcessEnv = process.env): string | null {
  try {
    return execFileSync("git", args, {
      encoding: "utf8",
      env,
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return null;
  }
}

function readOr(path: string, fallback: string): string {
  try {
    return readFileSync(path, "utf8").trim();
  } catch {
    return fallback;
  }
}

function workingTreeHash(gitDir: string): string | null {
  const scratch = mkdtempSync(join(tmpdir(), "verify-on-stop-"));
  const env = { ...process.env, GIT_INDEX_FILE: join(scratch, "index") };
  try {
    copyFileSync(join(gitDir, "index"), env.GIT_INDEX_FILE);
    if (git(["add", "-A"], env) === null) return null;
    return git(["write-tree"], env);
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

function allowStop(systemMessage?: string): never {
  if (systemMessage) console.log(JSON.stringify({ systemMessage }));
  process.exit(0);
}

const hookInput = JSON.parse(readFileSync(0, "utf8") || "{}") as { session_id?: string };
process.chdir(process.env.CLAUDE_PROJECT_DIR ?? ".");

const gitDir = git(["rev-parse", "--absolute-git-dir"]);
if (gitDir === null) allowStop();

const state = workingTreeHash(gitDir);
if (state === null) allowStop();

const mainTree =
  git(["rev-parse", "-q", "--verify", "origin/main^{tree}"]) ??
  git(["rev-parse", "-q", "--verify", "main^{tree}"]);
const passedFile = join(gitDir, "claude-verify-passed");
if (state === mainTree || readOr(passedFile, "") === state) allowStop();

const verification = spawnSync(process.execPath, ["scripts/verify.ts"], { encoding: "utf8" });
const blocksFile = join(gitDir, `claude-verify-blocks-${hookInput.session_id ?? "unknown"}`);

if (verification.status === 0) {
  writeFileSync(passedFile, state);
  rmSync(blocksFile, { force: true });
  allowStop();
}

const blocks = Number(readOr(blocksFile, "0")) + 1;
if (blocks > MAX_CONSECUTIVE_BLOCKS) {
  rmSync(blocksFile, { force: true });
  allowStop(
    `verify-on-stop: チェックが${MAX_CONSECUTIVE_BLOCKS}回続けて失敗したため、エージェントを止めずに終了させました。チェックは失敗したままです`,
  );
}
writeFileSync(blocksFile, String(blocks));

process.stderr.write(
  `チェックが失敗しています。修正してから作業を終えてください。直せない場合は、その理由をオーナーに報告してください。\n\n${verification.stdout}${verification.stderr}`,
);
process.exit(BLOCKING_EXIT_CODE);
