import { spawnSync } from "node:child_process";

const OUTPUT_TAIL_LINES = 60;

const STEPS: readonly (readonly [string, ...string[]])[] = [
  ["pnpm", "exec", "vp", "check"],
  ["pnpm", "exec", "tsc", "--noEmit", "-p", "."],
  ["pnpm", "exec", "vp", "test", "run"],
  [process.execPath, "scripts/check-comments.ts"],
  [process.execPath, "scripts/check-migrations.ts"],
];

function displayCommand([command, ...args]: readonly string[]): string {
  return [command === process.execPath ? "node" : command, ...args].join(" ");
}

let failed = false;
for (const step of STEPS) {
  const [command, ...args] = step;
  const result = spawnSync(command, args, { encoding: "utf8" });
  if (result.status === 0) {
    console.log(`ok   ${displayCommand(step)}`);
    continue;
  }
  failed = true;
  const output = `${result.stdout ?? ""}${result.stderr ?? ""}${result.error?.message ?? ""}`;
  console.error(`FAIL ${displayCommand(step)}`);
  console.error(output.trimEnd().split("\n").slice(-OUTPUT_TAIL_LINES).join("\n"));
}

if (failed) process.exitCode = 1;
