import { describe, expect, it } from "vite-plus/test";
import { type Label, planLabelSync, readDesiredLabels } from "../scripts/sync-labels";

const desired = readDesiredLabels();

function label(name: string, color = "000000", description = ""): Label {
  return { name, color, description };
}

describe("ラベルの定義ファイル", () => {
  it("ラベル名と以前の名前が、大文字小文字を区別せずに重複しない", () => {
    const names = desired.flatMap((l) => [l.name, ...l.previousNames]).map((n) => n.toLowerCase());
    expect(new Set(names).size).toBe(names.length);
  });

  it("色は#なしの6桁の16進数で書く", () => {
    for (const l of desired) expect(l.color).toMatch(/^[0-9a-f]{6}$/);
  });

  it("GitHubの上限に収まる長さで、説明を必ず書く", () => {
    for (const l of desired) {
      expect(l.name.length).toBeLessThanOrEqual(50);
      expect(l.description.length).toBeGreaterThan(0);
      expect(l.description.length).toBeLessThanOrEqual(100);
    }
  });
});

describe("planLabelSync", () => {
  it("定義にないラベルを作る", () => {
    expect(planLabelSync([{ ...label("運用"), previousNames: [] }], [])).toEqual([
      { kind: "create", label: label("運用") },
    ]);
  });

  it("以前の名前のラベルは、Issueとの紐づけを保つため削除せず名前を変える", () => {
    const plan = planLabelSync(
      [{ ...label("ドキュメントその他", "0075ca", "説明"), previousNames: ["documentation"] }],
      [label("documentation", "0075ca", "Improvements")],
    );
    expect(plan).toEqual([
      {
        kind: "update",
        currentName: "documentation",
        label: label("ドキュメントその他", "0075ca", "説明"),
      },
    ]);
  });

  it("色や説明が違えば更新し、同じなら何もしない", () => {
    const wanted = { ...label("不具合", "d73a4a", "説明"), previousNames: [] };
    expect(planLabelSync([wanted], [label("不具合", "D73A4A", "説明")])).toEqual([]);
    expect(planLabelSync([wanted], [label("不具合", "ffffff", "説明")])).toEqual([
      { kind: "update", currentName: "不具合", label: label("不具合", "d73a4a", "説明") },
    ]);
  });

  it("定義にないラベルは削除する", () => {
    expect(planLabelSync([], [label("wontfix")])).toEqual([{ kind: "delete", name: "wontfix" }]);
  });

  it("同じ名前のラベルが既にあれば、以前の名前のラベルは名前を変えずに削除する", () => {
    const plan = planLabelSync(
      [{ ...label("不具合"), previousNames: ["bug"] }],
      [label("不具合"), label("bug")],
    );
    expect(plan).toEqual([{ kind: "delete", name: "bug" }]);
  });
});
