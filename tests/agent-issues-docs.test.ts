import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vite-plus/test";

const setup = readFileSync("docs/agent-issues.md", "utf8");
const procedure = readFileSync("docs/agent-issues-procedure.md", "utf8");

const createdLabels = [...setup.matchAll(/gh label create (\S+)/g)].map(([, name]) => name);
const automationPrompts = [...setup.matchAll(/--prompt "([^"]+)"/g)].map(([, prompt]) => prompt);

describe("Agentラベルで着手するBotの設定手順", () => {
  it("automationのプロンプトが、リポジトリにある手順書を読ませる", () => {
    expect(automationPrompts).toHaveLength(2);
    for (const prompt of automationPrompts) {
      const [, path] = prompt.match(/repos\/eve68k\/card-manager\/contents\/(\S+)/) ?? [];
      expect(path).toBe("docs/agent-issues-procedure.md");
      expect(existsSync(path)).toBe(true);
    }
  });

  it("機能実装と不具合修正のBotが、不具合ラベルの有無で重ならずにIssueを分け合う", () => {
    const queries = automationPrompts.map((prompt) => prompt.match(/検索条件は '([^']+)'/)?.[1]);
    expect(queries).toEqual(["label:Agent -label:不具合", "label:Agent label:不具合"]);
  });

  it("手順書が使う状態のラベルを、すべて設定手順で作る", () => {
    const usedLabels = new Set(procedure.match(/agent:[a-z-]+/g));
    expect([...usedLabels].sort()).toEqual(createdLabels.filter((name) => name !== "Agent").sort());
  });

  it("手順書は、作業中・回答待ち・PR済みのIssueを未着手の検索から外す", () => {
    expect(procedure).toContain(
      "-label:agent:working -label:agent:needs-input -label:agent:pr-open",
    );
  });

  it("ワーカーはIssueごとに新しいworktreeで起動する", () => {
    expect(procedure).toMatch(/worker-start [^\n]*--worktree new-child/);
  });
});
