import { definePlugin, defineRule, type ESTree } from "vite-plus/lint/plugins";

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

export default definePlugin({
  meta: { name: "card-manager" },
  rules: {
    "no-comments": noComments,
    "japanese-test-title": japaneseTestTitle,
  },
});
