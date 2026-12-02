import { describe, expect, it } from "vite-plus/test";
import { commentLines } from "../scripts/check-comments";
import { changedFiles, migrationsMissingFromJournal } from "../scripts/check-migrations";
import {
  entriesMissingFromCommittedLock,
  githubErrorAnnotation,
  lockDriftMessage,
} from "../scripts/check-void-lock";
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

describe("void.lock.jsonの差分の検査", () => {
  const committed = {
    resolved: { d1_databases: [{ binding: "DB", database_id: "d1" }], name: "app" },
  };

  it("deployでlockに増えたリソースのエントリを、void.config.tsに書き足すものとして返す", () => {
    const current = {
      resolved: {
        ...committed.resolved,
        kv_namespaces: [{ binding: "KV", id: "kv1" }],
      },
    };
    expect(entriesMissingFromCommittedLock(committed, current)).toEqual([
      'kv_namespaces: {"binding":"KV","id":"kv1"}',
    ]);
  });

  it("コミット済みのエントリは返さない", () => {
    expect(entriesMissingFromCommittedLock(committed, committed)).toEqual([]);
  });

  it("失敗メッセージに、書き足すエントリと直す手順を含める", () => {
    const message = lockDriftMessage(['kv_namespaces: {"binding":"KV","id":"kv1"}']);
    expect(message).toContain('kv_namespaces: {"binding":"KV","id":"kv1"}');
    expect(message).toContain("void.config.ts");
    expect(message).toContain("pnpm build");
  });

  it("書き足すエントリがなければ、lockを作り直す手順だけを示す", () => {
    const message = lockDriftMessage([]);
    expect(message).toContain("pnpm build");
    expect(message).not.toContain("書き足す");
  });

  it("GitHub Actionsの注釈に複数行のメッセージを壊さずに渡す", () => {
    expect(githubErrorAnnotation("a: b, c", "1行目\n100%")).toBe(
      "::error title=a%3A b%2C c::1行目%0A100%25",
    );
  });
});
