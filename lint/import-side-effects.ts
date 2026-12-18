import { defineRule, type ESTree } from "vite-plus/lint/plugins";
import { projectPath } from "./feature-boundaries.ts";

const BUNDLED_DIRECTORIES = new Set(["src", "pages", "routes", "middleware", "crons"]);
const TEST_FILE = /\.(test|spec)\.[cm]?[jt]sx?$/;
const TEST_SUPPORT = /^src\/shared\/testing\//;
const STYLESHEET = /\.css$/;

const DECLARATIONS = new Set<ESTree.Statement["type"] | ESTree.ModuleDeclaration["type"]>([
  "ExportAllDeclaration",
  "ExportDefaultDeclaration",
  "ExportNamedDeclaration",
  "FunctionDeclaration",
  "ClassDeclaration",
  "VariableDeclaration",
  "TSTypeAliasDeclaration",
  "TSInterfaceDeclaration",
  "TSEnumDeclaration",
  "TSModuleDeclaration",
  "TSDeclareFunction",
  "EmptyStatement",
]);

function isBundled(path: string): boolean {
  const [top] = path.split("/");
  return (
    top !== undefined &&
    BUNDLED_DIRECTORIES.has(top) &&
    !TEST_FILE.test(path) &&
    !TEST_SUPPORT.test(path)
  );
}

function isSideEffectImport(node: ESTree.ImportDeclaration): boolean {
  return (
    node.specifiers.length === 0 &&
    node.importKind !== "type" &&
    !STYLESHEET.test(String(node.source.value))
  );
}

export const importSideEffects = defineRule({
  meta: {
    type: "problem",
    messages: {
      sideEffectImport:
        "package.json の sideEffects は CSS だけを副作用のあるファイルとしています。名前を import しないモジュールの読み込みは、本番ビルドで落とされます。必要な処理は関数として export し、呼び出してください。",
      topLevelStatement:
        "package.json の sideEffects は CSS だけを副作用のあるファイルとしています。import しただけで動く処理 (グローバルへの登録やポリフィルなど) は、使われないモジュールごと本番ビルドで落とされます。関数として export し、呼び出してください。",
    },
  },
  create(context) {
    if (!isBundled(projectPath(context.cwd, context.filename))) return {};
    return {
      Program(program) {
        for (const statement of program.body) {
          if (statement.type === "ImportDeclaration") {
            if (isSideEffectImport(statement))
              context.report({ node: statement, messageId: "sideEffectImport" });
            continue;
          }
          if (statement.type === "ExpressionStatement" && statement.directive) continue;
          if (!DECLARATIONS.has(statement.type))
            context.report({ node: statement, messageId: "topLevelStatement" });
        }
      },
    };
  },
});
