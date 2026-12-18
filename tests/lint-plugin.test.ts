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
        filename: "/repo/src/shared/forms/draft-form.tsx",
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

describe("機能の境界を守らせるルール", () => {
  const code = (specifier: string) => `import { a } from "${specifier}";`;
  tester.run("feature-boundaries", rules["feature-boundaries"]!, {
    valid: [
      { code: code("#features/contacts"), filename: "pages/index.tsx" },
      { code: code("#features/contacts/server"), filename: "pages/index.server.ts" },
      { code: code("#features/contacts/server"), filename: "routes/api/a.ts" },
      { code: code("#features/card-image/server"), filename: "src/features/contacts/server.ts" },
      {
        code: 'import type { A } from "#features/contacts/server";',
        filename: "pages/contacts/new.tsx",
      },
      {
        code: 'import { type A } from "#features/contacts/server";',
        filename: "pages/contacts/new.tsx",
      },
      {
        code: code("#features/events"),
        filename: "src/features/contacts/ContactFields/ContactFields.tsx",
      },
      { code: code("../social"), filename: "src/features/contacts/ContactList/ContactList.tsx" },
      {
        code: code("./ContactList"),
        filename: "src/features/contacts/ContactList/ContactList.test.tsx",
      },
      {
        code: code("#shared/ui/Dialog/Dialog.tsx"),
        filename: "src/features/events/EventFields/EventFields.tsx",
      },
      { code: code("../PendingButton/PendingButton"), filename: "src/shared/ui/Dialog/Dialog.tsx" },
      { code: code("../ui/PendingButton/PendingButton"), filename: "src/shared/forms/pending.ts" },
      { code: code("./format"), filename: "src/event-dates.ts" },
      { code: code("../src/components/Dialog"), filename: "tests/dialog.test.tsx" },
      { code: code("void/db"), filename: "src/features/events/repository.ts" },
    ],
    invalid: [
      {
        code: code("#features/contacts/repository"),
        filename: "pages/index.server.ts",
        errors: [{ messageId: "deepFeatureImport" }],
      },
      {
        code: code("#features/contacts"),
        filename: "src/features/contacts/ContactList/ContactList.tsx",
        errors: [{ messageId: "ownFeatureAlias" }],
      },
      {
        code: code("#shared/ui/Dialog/Dialog.tsx"),
        filename: "src/shared/forms/draft-form.tsx",
        errors: [{ messageId: "ownSharedAlias" }],
      },
      {
        code: code("#features/contacts"),
        filename: "src/shared/ui/Dialog/Dialog.tsx",
        errors: [{ messageId: "sharedImportsFeature" }],
      },
      {
        code: code("../../features/contacts"),
        filename: "src/shared/ui/Dialog.tsx",
        errors: [{ messageId: "sharedImportsFeature" }],
      },
      {
        code: code("../../src/features/contacts/social"),
        filename: "pages/contacts/new.tsx",
        errors: [{ messageId: "relativeIntoFeature" }],
      },
      {
        code: code("../events/event-dates"),
        filename: "src/features/contacts/schemas.ts",
        errors: [{ messageId: "relativeIntoFeature" }],
      },
      {
        code: code("./features/card-image/card-image"),
        filename: "src/schemas.ts",
        errors: [{ messageId: "relativeIntoFeature" }],
      },
      {
        code: code("../../shared/format"),
        filename: "src/features/events/event-dates.ts",
        errors: [{ messageId: "relativeIntoShared" }],
      },
      {
        code: code("../../../pages/index.server"),
        filename: "src/features/contacts/repository.ts",
        errors: [{ messageId: "importsApp" }],
      },
      {
        code: code("#features/contacts/server"),
        filename: "pages/contacts/new.tsx",
        errors: [{ messageId: "serverEntryFromClient" }],
      },
      {
        code: code("#features/card-image/server"),
        filename: "src/features/contacts/ContactFields/ContactFields.tsx",
        errors: [{ messageId: "serverEntryFromClient" }],
      },
      {
        code: 'export { a } from "#features/contacts/repository";',
        filename: "src/schemas.ts",
        errors: [{ messageId: "deepFeatureImport" }],
      },
      {
        code: 'const m = await import("../src/features/contacts/social");',
        filename: "tests/social.test.ts",
        errors: [{ messageId: "relativeIntoFeature" }],
      },
    ],
  });
});

describe("import しただけで動く処理を禁止するルール", () => {
  tester.run("import-side-effects", rules["import-side-effects"]!, {
    valid: [
      {
        code: 'import "./ContactList.css";',
        filename: "src/features/contacts/ContactList/ContactList.tsx",
      },
      { code: 'import { a } from "./a";\nexport const b = a();', filename: "src/shared/format.ts" },
      { code: "export default function Page() {}", filename: "pages/index.tsx" },
      { code: "export default defineHandler(() => null);", filename: "routes/api/a.ts" },
      { code: '"use client";\nexport const a = 1;', filename: "pages/index.tsx" },
      { code: 'import type {} from "./a";', filename: "src/shared/format.ts" },
      {
        code: 'import "#shared/testing/dom.ts";',
        filename: "src/features/contacts/social.test.ts",
      },
      { code: "Object.assign(globalThis, {});", filename: "src/shared/testing/dom.ts" },
      { code: 'import "./polyfill";', filename: "scripts/verify.ts" },
    ],
    invalid: [
      {
        code: 'import "./polyfill";',
        filename: "src/shared/format.ts",
        errors: [{ messageId: "sideEffectImport" }],
      },
      {
        code: "globalThis.a = 1;",
        filename: "src/features/events/event-dates.ts",
        errors: [{ messageId: "topLevelStatement" }],
      },
      {
        code: 'if (typeof window !== "undefined") register();',
        filename: "pages/layout.tsx",
        errors: [{ messageId: "topLevelStatement" }],
      },
      {
        code: "customElements.define('x-a', A);",
        filename: "middleware/auth.ts",
        errors: [{ messageId: "topLevelStatement" }],
      },
    ],
  });
});
