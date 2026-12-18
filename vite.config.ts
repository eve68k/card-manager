import { defineConfig } from "vite-plus";
import { voidPlugin } from "void";
import { voidReact } from "@void/react/plugin";

const REGENERATED_BY_VOID_AND_DRIZZLE = ["void.lock.json", "db/migrations/**"];

export default defineConfig({
  plugins: [voidPlugin(), voidReact({ react: { compiler: true } })],
  lint: {
    plugins: ["unicorn", "typescript", "oxc", "import"],
    jsPlugins: ["./lint/plugin.ts"],
    rules: {
      "card-manager/no-comments": "error",
      "card-manager/japanese-test-title": "error",
      "card-manager/pending-submit-button": "error",
      "card-manager/use-draft-form": "error",
      "card-manager/feature-boundaries": "error",
      "card-manager/import-side-effects": "error",
      "no-alert": "error",
      "import/no-cycle": "error",
    },
  },
  fmt: {
    ignorePatterns: REGENERATED_BY_VOID_AND_DRIZZLE,
  },
});
