import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { describe, expect, it } from "vite-plus/test";
import { structureProblems } from "../lint/structure";

function repositoryFiles(): string[] {
  return execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard", "-z"], {
    encoding: "utf8",
  })
    .split("\0")
    .filter((file) => file !== "" && existsSync(file));
}

describe("structureProblems", () => {
  it("今のリポジトリのファイル配置を受け付ける", () => {
    expect(structureProblems(repositoryFiles())).toEqual([]);
  });

  it("機能のディレクトリに入口・部品のディレクトリ・隣に置いたテストがそろっていれば受け付ける", () => {
    const files = [
      "src/features/contacts/index.ts",
      "src/features/contacts/server.ts",
      "src/features/contacts/social.ts",
      "src/features/contacts/social.test.ts",
      "src/features/contacts/ContactList/ContactList.tsx",
      "src/features/contacts/ContactList/ContactList.test.tsx",
      "src/features/contacts/ContactList/useContactFilter.ts",
      "src/shared/format.ts",
      "src/shared/ui/Dialog/Dialog.tsx",
      "src/shared/forms/draft-form.tsx",
      "src/shared/forms/draft-form.test.tsx",
      "src/shared/testing/dom.ts",
    ];
    expect(structureProblems(files)).toEqual([]);
  });

  it.each(["src/new-helper.ts", "src/components/ContactList.tsx", "src/repository/contacts.ts"])(
    "src/ の features/ と shared/ の外に置いた %s を指摘する",
    (file) => {
      expect(structureProblems([file])).toEqual([
        expect.stringContaining(`${file}: src/ の下には features/ と shared/ だけ`),
      ]);
    },
  );

  it("FEATURES にない機能と、入口の index.ts がない機能を指摘する", () => {
    expect(structureProblems(["src/features/billing/index.ts"])).toEqual([
      expect.stringContaining("機能 billing は lint/structure.ts の FEATURES にありません"),
    ]);
    expect(structureProblems(["src/features/events/repository.ts"])).toEqual([
      expect.stringContaining("src/features/events/index.ts がありません"),
    ]);
  });

  it("src/features の直下に置いたファイルを指摘する", () => {
    expect(structureProblems(["src/features/index.ts"])).toEqual([
      expect.stringContaining("src/features の直下にはファイルを置かず"),
    ]);
  });

  it("部品が同じ名前のディレクトリに入っていないと指摘する", () => {
    expect(
      structureProblems(["src/features/events/index.ts", "src/features/events/EventFields.tsx"]),
    ).toEqual([expect.stringContaining("src/features/events/EventFields/EventFields.tsx")]);
  });

  it("テストの隣に同じ名前の対象がないと指摘する", () => {
    expect(
      structureProblems([
        "src/features/storage-usage/index.ts",
        "src/features/storage-usage/r2-usage.ts",
        "src/features/storage-usage/upload-limit.test.ts",
      ]),
    ).toEqual([expect.stringContaining("upload-limit.test.ts: テストは対象と同じディレクトリ")]);
  });

  it("src/shared の決まった分類以外のディレクトリを指摘する", () => {
    expect(structureProblems(["src/shared/hooks/useFoo.ts"])).toEqual([
      expect.stringContaining("ui, forms, db, backend, testing のどれか"),
    ]);
  });

  it.each([
    ["pages/contacts/new.test.tsx", "Void がページとして扱います"],
    ["pages/contacts/_components/Card.tsx", "Void が読み飛ばします"],
    ["pages/contacts/helpers.ts", ".server.ts だけにしてください"],
  ])("pages/ に置いた %s を指摘する", (file, message) => {
    expect(structureProblems([file])).toEqual([expect.stringContaining(message)]);
  });

  it("pages/ のページ・.server.ts・レイアウト・エラー画面・名前付きレイアウトは受け付ける", () => {
    const files = [
      "pages/layout.tsx",
      "pages/_error.tsx",
      "pages/_not-found.tsx",
      "pages/_layouts/landing.tsx",
      "pages/contacts/[id]/edit.tsx",
      "pages/contacts/[id]/edit.server.ts",
      "pages/style.css",
    ];
    expect(structureProblems(files)).toEqual([]);
  });
});
