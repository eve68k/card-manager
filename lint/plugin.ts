import { definePlugin, defineRule, type ESTree } from "vite-plus/lint/plugins";
import { featureBoundaries } from "./feature-boundaries.ts";
import { importSideEffects } from "./import-side-effects.ts";

const noComments = defineRule({
  meta: {
    type: "suggestion",
    messages: {
      noComments:
        "コードコメントは禁止です。意図は命名・型・API の形・テストで表し、変更の理由はコミットメッセージに書いてください。",
    },
  },
  create(context) {
    return {
      Program() {
        for (const comment of context.sourceCode.getAllComments()) {
          if (comment.type === "Shebang") continue;
          context.report({ loc: comment.loc, messageId: "noComments" });
        }
      },
    };
  },
});

const TEST_TITLE_CALLEES = new Set(["describe", "it", "test"]);
const JAPANESE = /[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/u;
const IDENTIFIER_PATH = /^[A-Za-z_$][\w$]*(\.[A-Za-z_$][\w$]*)*$/;

function calleeName(callee: ESTree.Expression | ESTree.Super): string | null {
  switch (callee.type) {
    case "Identifier":
      return callee.name;
    case "MemberExpression":
      return calleeName(callee.object);
    case "CallExpression":
      return calleeName(callee.callee);
    default:
      return null;
  }
}

function literalTitle(node: ESTree.Argument): string | null {
  if (node.type === "Literal" && typeof node.value === "string") return node.value;
  if (node.type === "TemplateLiteral") return node.quasis.map((q) => q.value.cooked ?? "").join("");
  return null;
}

const japaneseTestTitle = defineRule({
  meta: {
    type: "suggestion",
    messages: {
      notJapanese: "テストのタイトルは、期待する振る舞いを日本語で書いてください。",
      describeNotJapanese:
        "describe のタイトルは、テスト対象の識別子 (例: parseTags) か、日本語で書いてください。",
    },
  },
  create(context) {
    return {
      CallExpression(node) {
        const name = calleeName(node.callee);
        if (name === null || !TEST_TITLE_CALLEES.has(name)) return;
        const [first] = node.arguments;
        if (!first) return;
        const title = literalTitle(first);
        if (title === null || JAPANESE.test(title)) return;
        if (name === "describe") {
          if (!IDENTIFIER_PATH.test(title))
            context.report({ node: first, messageId: "describeNotJapanese" });
          return;
        }
        context.report({ node: first, messageId: "notJapanese" });
      },
    };
  },
});

const pendingSubmitButton = defineRule({
  meta: {
    type: "suggestion",
    messages: {
      usePendingButton:
        "送信ボタンには PendingButton を使い、処理中はスピナーを出して無効にしてください。",
    },
  },
  create(context) {
    return {
      JSXOpeningElement(node) {
        if (node.name.type !== "JSXIdentifier" || node.name.name !== "button") return;
        const isSubmit = node.attributes.some(
          (attribute) =>
            attribute.type === "JSXAttribute" &&
            attribute.name.type === "JSXIdentifier" &&
            attribute.name.name === "type" &&
            attribute.value?.type === "Literal" &&
            attribute.value.value === "submit",
        );
        if (isSubmit) context.report({ node, messageId: "usePendingButton" });
      },
    };
  },
});

const FORM_PRIMITIVES = new Set(["Form", "useForm"]);
const DRAFT_FORM_MODULE = /(^|[\\/])src[\\/]shared[\\/]forms[\\/]draft-form\.tsx$/;

const useDraftForm = defineRule({
  meta: {
    type: "problem",
    messages: {
      useDraftForm:
        "{{name}} を @void/react から直接使わず、src/shared/forms/draft-form.tsx の useDraftForm と DraftFormView を使ってください。サーバーエラーや通信失敗で入力内容が失われないようにするためです。",
    },
  },
  create(context) {
    if (DRAFT_FORM_MODULE.test(context.filename)) return {};
    return {
      ImportDeclaration(node) {
        if (node.source.value !== "@void/react") return;
        for (const specifier of node.specifiers) {
          if (specifier.type !== "ImportSpecifier") continue;
          const imported = specifier.imported;
          const name = imported.type === "Identifier" ? imported.name : String(imported.value);
          if (FORM_PRIMITIVES.has(name))
            context.report({ node: specifier, messageId: "useDraftForm", data: { name } });
        }
      },
    };
  },
});

export default definePlugin({
  meta: { name: "card-manager" },
  rules: {
    "no-comments": noComments,
    "japanese-test-title": japaneseTestTitle,
    "pending-submit-button": pendingSubmitButton,
    "use-draft-form": useDraftForm,
    "feature-boundaries": featureBoundaries,
    "import-side-effects": importSideEffects,
  },
});
