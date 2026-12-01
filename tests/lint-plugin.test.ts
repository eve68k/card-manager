import { describe, it } from "vite-plus/test";
import { RuleTester } from "vite-plus/lint/plugins-dev";
import plugin from "../lint/plugin";

RuleTester.describe = describe;
RuleTester.it = it;

const tester = new RuleTester();
const rules = plugin.rules;

describe("コメントを禁止するルール", () => {
  tester.run("no-comments", rules["no-comments"]!, {
    valid: [
      "const a = 1;",
      "#!/usr/bin/env node\nconst a = 1;",
      'const url = "https://example.com";',
    ],
    invalid: [
      { code: "// 説明\nconst a = 1;", errors: [{ messageId: "noComments" }] },
      { code: "/** JSDoc */\nfunction f() {}", errors: [{ messageId: "noComments" }] },
      { code: "const a = 1; /* 末尾 */", errors: [{ messageId: "noComments" }] },
      { code: "// oxlint-disable-next-line\nconst a = 1;", errors: [{ messageId: "noComments" }] },
      {
        code: "const e = <div>{/* JSX */}</div>;",
        filename: "a.tsx",
        errors: [{ messageId: "noComments" }],
      },
    ],
  });
});

describe("テストのタイトルを日本語にするルール", () => {
  tester.run("japanese-test-title", rules["japanese-test-title"]!, {
    valid: [
      'it("空の配列を返す", () => {});',
      'test("空の配列を返す", () => {});',
      "it(`${name}を返す`, () => {});",
      'describe("parseTags", () => {});',
      'describe("SOCIAL_SERVICES.x", () => {});',
      'describe("表示用ヘルパー", () => {});',
      'it.each([1])("%sを返す", () => {});',
      "it(title, () => {});",
    ],
    invalid: [
      { code: 'it("returns empty array", () => {});', errors: [{ messageId: "notJapanese" }] },
      { code: 'test.skip("works", () => {});', errors: [{ messageId: "notJapanese" }] },
      { code: 'it.each([1])("returns %s", () => {});', errors: [{ messageId: "notJapanese" }] },
      {
        code: 'describe("display helpers", () => {});',
        errors: [{ messageId: "describeNotJapanese" }],
      },
    ],
  });
});

describe("送信ボタンに処理中の表示を求めるルール", () => {
  tester.run("pending-submit-button", rules["pending-submit-button"]!, {
    valid: [
      { code: '<button type="button">やめる</button>;', filename: "a.tsx" },
      {
        code: '<PendingButton type="submit" pending={p}>保存</PendingButton>;',
        filename: "a.tsx",
      },
    ],
    invalid: [
      {
        code: '<button type="submit">保存</button>;',
        filename: "a.tsx",
        errors: [{ messageId: "usePendingButton" }],
      },
    ],
  });
});

describe("フォームに下書きの保持を求めるルール", () => {
  tester.run("use-draft-form", rules["use-draft-form"]!, {
    valid: [
      { code: 'import { Link, action } from "@void/react";', filename: "pages/a.tsx" },
      {
        code: 'import { Form, useForm } from "@void/react";',
        filename: "/repo/src/draft-form.tsx",
      },
    ],
    invalid: [
      {
        code: 'import { useForm } from "@void/react";',
        filename: "pages/a.tsx",
        errors: [{ messageId: "useDraftForm" }],
      },
      {
        code: 'import { Form as F, Link } from "@void/react";',
        filename: "pages/a.tsx",
        errors: [{ messageId: "useDraftForm" }],
      },
    ],
  });
});
