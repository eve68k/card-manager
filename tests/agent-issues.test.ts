import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vite-plus/test";
import {
  automationArgs,
  isAgentState,
  labelChange,
  oldestPendingIssue,
  pendingSearchQuery,
  precheckCommand,
} from "../scripts/agent-issues";

const issue = (number: number, createdAt: string, ...labels: string[]) => ({
  number,
  createdAt,
  labels: labels.map((name) => ({ name })),
});

describe("oldestPendingIssue", () => {
  it("Agentラベルが付き、作業中・回答待ち・PR済みでないIssueのうち最も古いものを選ぶ", () => {
    const issues = [
      issue(5, "2026-11-05T00:00:00Z", "Agent"),
      issue(1, "2026-11-01T00:00:00Z", "Agent", "agent:working"),
      issue(2, "2026-11-02T00:00:00Z", "Agent", "agent:needs-input"),
      issue(3, "2026-11-03T00:00:00Z", "Agent", "agent:pr-open"),
      issue(4, "2026-11-04T00:00:00Z", "Agent", "運用"),
    ];
    expect(oldestPendingIssue(issues)).toBe(4);
  });

  it("Agentラベルのないものや、対象がないときはnullを返す", () => {
    expect(oldestPendingIssue([issue(1, "2026-11-01T00:00:00Z", "運用")])).toBeNull();
    expect(oldestPendingIssue([])).toBeNull();
  });
});

describe("labelChange", () => {
  it("指定した状態のラベルだけを付け、ほかの状態のラベルを外す", () => {
    expect(labelChange("needs-input")).toEqual([
      "--remove-label",
      "agent:working",
      "--add-label",
      "agent:needs-input",
      "--remove-label",
      "agent:pr-open",
    ]);
  });

  it("未知の状態名を受け付けない", () => {
    expect(isAgentState("pr-open")).toBe(true);
    expect(isAgentState("done")).toBe(false);
  });
});

describe("自動着手のautomation", () => {
  it("未着手のIssueを、状態のラベルを除外する検索で探す", () => {
    expect(pendingSearchQuery()).toBe(
      "label:Agent -label:agent:working -label:agent:needs-input -label:agent:pr-open",
    );
  });

  it("precheckは、検索の件数が0より大きいときだけ成功するシェルのコマンドになる", () => {
    const command = precheckCommand().replace(/\$\(gh [^)]*\)/, "$(echo $COUNT)");
    const exitCode = (count: string) => {
      try {
        execFileSync("sh", ["-c", command], { env: { ...process.env, COUNT: count } });
        return 0;
      } catch {
        return 1;
      }
    };
    expect(exitCode("2")).toBe(0);
    expect(exitCode("0")).toBe(1);
  });

  it("実行ごとにorigin/mainから新しいworktreeを作り、Claudeで動かす", () => {
    const args = automationArgs("/repo");
    const option = (name: string) => args[args.indexOf(name) + 1];
    expect(option("--workspace-mode")).toBe("new-per-run");
    expect(option("--base-branch")).toBe("origin/main");
    expect(option("--repo")).toBe("path:/repo");
    expect(option("--provider")).toBe("claude");
    expect(option("--precheck")).toBe(precheckCommand());
  });
});
