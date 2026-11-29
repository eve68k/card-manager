import { describe, expect, it } from "vite-plus/test";
import { commentLines } from "../scripts/check-comments";
import { changedFiles, migrationsMissingFromJournal } from "../scripts/check-migrations";
import { pullRequestTitleProblems } from "../scripts/check-pull-request-title";

describe("commentLines", () => {
  it("YAMLのコメントの行を返す", () => {
    expect(commentLines("a.yml", "name: CI\n# 理由\non: push # 末尾\n")).toEqual([2, 3]);
  });

  it("YAMLのrunブロックや文字列の中の#はコメントとみなさない", () => {
    const source = 'steps:\n  - run: |\n      echo "#1"\n      # shell\n  - name: "PR #1"\n';
    expect(commentLines("a.yml", source)).toEqual([]);
  });

  it("CSSのコメントの行を返し、文字列の中の/*は無視する", () => {
    expect(commentLines("a.css", 'a { content: "/*"; }\n/* 理由 */\nb {}\n')).toEqual([2]);
  });

  it("SQLではVoidとDrizzleが使う指示だけを許し、それ以外のコメントの行を返す", () => {
    const source =
      "-- void:allow-destructive\nDROP TABLE `a`;--> statement-breakpoint\n-- 理由\nSELECT '--';\n";
    expect(commentLines("a.sql", source)).toEqual([3]);
  });

  it("検査対象外の拡張子では何も返さない", () => {
    expect(commentLines("README.md", "<!-- メモ -->")).toEqual([]);
  });
});

describe("マイグレーションの検査", () => {
  it("void db generateで追加・変更されたファイルを検出する", () => {
    const before = new Map([["a.sql", "x"]]);
    const after = new Map([
      ["a.sql", "x"],
      ["b.sql", "y"],
    ]);
    expect(changedFiles(before, after)).toEqual(["b.sql"]);
    expect(changedFiles(before, new Map([["a.sql", "z"]]))).toEqual(["a.sql"]);
  });

  it("ジャーナルにないSQLファイルを手書きのマイグレーションとして検出する", () => {
    expect(migrationsMissingFromJournal(["0001_a.sql", "0002_b.sql"], ["0001_a"])).toEqual([
      "0002_b.sql",
    ]);
  });
});

describe("pullRequestTitleProblems", () => {
  it("Conventional Commitsのtypeと日本語の要約からなるタイトルを受け付ける", () => {
    expect(pullRequestTitleProblems("feat: 人物を検索できるようにする")).toEqual([]);
    expect(pullRequestTitleProblems("fix(avatar)!: 画像の取得失敗をキャッシュしない")).toEqual([]);
  });

  it("typeがないタイトルや未知のtypeを拒否する", () => {
    expect(pullRequestTitleProblems("人物を検索できるようにする")).toHaveLength(1);
    expect(pullRequestTitleProblems("feature: 人物を検索できるようにする")).toHaveLength(1);
  });

  it("要約が日本語でないタイトルを拒否する", () => {
    expect(pullRequestTitleProblems("feat: add search")).toHaveLength(1);
  });
});
