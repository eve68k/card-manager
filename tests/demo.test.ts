import { readdirSync } from "node:fs";
import initSqlJs from "sql.js";
import { describe, expect, it } from "vite-plus/test";
import { appPath, publicPath } from "../demo/base-path.ts";
import { browserD1 } from "../demo/bindings/d1.ts";
import { pageRoutes } from "../demo/page-files.ts";
import { demoBase } from "../demo/vite.config.ts";

describe("デモのURL", () => {
  it("GitHub Pagesのサブパスを、アプリのパスに付けたり外したりできる", () => {
    const base = "/card-manager/";
    for (const path of ["/", "/contacts/1", "/?tag=Rust"]) {
      expect(appPath(publicPath(path, base), base)).toBe(path);
    }
    expect(publicPath("/events", base)).toBe("/card-manager/events");
    expect(appPath("/card-manager", base)).toBe("/");
    expect(appPath("/events", base)).toBe("/events");
  });

  it.each([
    [undefined, "/card-manager/"],
    ["", "/"],
    ["/my-fork", "/my-fork/"],
  ])("Pagesのパスが %s のとき %s を基準にする", (basePath, expected) => {
    expect(demoBase(basePath)).toBe(expected);
  });
});

describe("pageRoutes", () => {
  it("レイアウトとエラー画面を除くすべてのページを、固定のパスを優先して並べる", () => {
    const files = readdirSync("pages", { recursive: true, encoding: "utf8" })
      .filter((file) => file.endsWith(".tsx"))
      .map((file) => `../pages/${file.replaceAll("\\", "/")}`);
    const paths = pageRoutes(files).map(({ path }) => path);
    expect(paths).toEqual(
      expect.arrayContaining(["/", "/events", "/contacts/:id", "/contacts/:id/edit"]),
    );
    expect(paths).toHaveLength(files.length - 3);
    expect(paths.indexOf("/contacts/new")).toBeLessThan(paths.indexOf("/contacts/:id"));
  });
});

describe("browserD1", () => {
  async function databaseWithParentAndChild() {
    const sql = await initSqlJs();
    const d1 = browserD1(new sql.Database());
    d1.exec("CREATE TABLE parent (id INTEGER PRIMARY KEY)");
    d1.exec(
      "CREATE TABLE child (parent_id INTEGER NOT NULL REFERENCES parent(id) ON DELETE CASCADE)",
    );
    d1.exec("INSERT INTO parent VALUES (1); INSERT INTO child VALUES (1);");
    const count = async (table: string) =>
      (await d1.binding.prepare(`SELECT count(*) AS n FROM ${table}`).all<{ n: number }>())
        .results[0]?.n;
    return { d1, count };
  }

  it("保存のために書き出したあとも、D1と同じように外部キーの連鎖削除が働く", async () => {
    const { d1, count } = await databaseWithParentAndChild();
    d1.export();
    await d1.binding.prepare("DELETE FROM parent WHERE id = ?").bind(1).run();
    expect(await count("child")).toBe(0);
  });

  it("まとめて実行した文の1つが失敗したら、すべて取り消す", async () => {
    const { d1, count } = await databaseWithParentAndChild();
    const insert = (id: number) => d1.binding.prepare("INSERT INTO parent VALUES (?)").bind(id);
    await expect(d1.binding.batch([insert(2), insert(1)])).rejects.toThrow("UNIQUE");
    expect(await count("parent")).toBe(1);
  });
});
