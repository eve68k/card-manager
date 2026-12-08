import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vite-plus/test";

const COMMAND_OUTSIDE_TOOLCHAIN = /\b(?:(?:pnpm|npm|npx) [a-z]+|(?:vp exec|vpx) wrangler\b)/gu;

function trackedFiles(...patterns: string[]): string[] {
  return execFileSync("git", ["ls-files", ...patterns], { encoding: "utf8" })
    .split("\n")
    .filter(Boolean);
}

describe("手元とCIで同じコマンドとバージョンを使う", () => {
  it("手順の文書・スクリプト・ワークフローは、pnpmやnpxではなくvpを、wranglerではなくcfを使う", () => {
    const files = trackedFiles(".github", ".claude/skills", "scripts", "*.md");
    expect(files.length).toBeGreaterThan(0);
    const found = files.flatMap((file) =>
      [...readFileSync(file, "utf8").matchAll(COMMAND_OUTSIDE_TOOLCHAIN)].map(
        ([command]) => `${file}: ${command}`,
      ),
    );
    expect(found).toEqual([]);
  });

  it("どのワークフローも、Nodeとpnpmをvpに用意させる", () => {
    const withoutVp = trackedFiles(".github/workflows").filter(
      (file) => !readFileSync(file, "utf8").includes("uses: voidzero-dev/setup-vp@"),
    );
    expect(withoutVp).toEqual([]);
  });

  it("vp・Node・pnpm・cfは、範囲ではなく1つのバージョンに固定する", () => {
    const { devDependencies, packageManager } = JSON.parse(readFileSync("package.json", "utf8"));
    expect(devDependencies["vite-plus"]).toMatch(/^\d+\.\d+\.\d+$/u);
    expect(devDependencies.cf).toMatch(/^\d+\.\d+\.\d+(?:-rc\.\d+)?$/u);
    expect(packageManager).toMatch(/^pnpm@\d+\.\d+\.\d+$/u);
    expect(readFileSync(".node-version", "utf8").trim()).toMatch(/^\d+\.\d+\.\d+$/u);
  });
});
