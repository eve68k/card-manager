import { fileURLToPath } from "node:url";
import { defaultClientConditions, defineConfig, type Plugin } from "vite-plus";

const DEFAULT_REPOSITORY = "eve68k/card-manager";

const root = fileURLToPath(new URL(".", import.meta.url));

function local(path: string): string {
  return fileURLToPath(new URL(path, import.meta.url));
}

export function demoBase(basePath: string | undefined): string {
  if (basePath === undefined) return "/card-manager/";
  return `/${basePath}/`.replace(/\/{2,}/g, "/");
}

const REPLACED_MODULES: Record<string, string> = {
  "@void/react": local("./shims/void-react.tsx"),
  "node:async_hooks": local("./shims/async-hooks.ts"),
  "cloudflare:workers": local("./shims/cloudflare-workers.ts"),
  "@schema": local("../db/schema.ts"),
};

function replaceServerOnlyModules(): Plugin {
  return {
    name: "demo:replace-server-only-modules",
    enforce: "pre",
    resolveId(source, importer) {
      if (source === "void") return this.resolve("void/handler", importer);
      const replacement = REPLACED_MODULES[source];
      if (!replacement || importer?.split("?")[0] === replacement) return null;
      return replacement;
    },
  };
}

function serveAppForUnknownPathsOnGitHubPages(): Plugin {
  return {
    name: "demo:github-pages-404",
    apply: "build",
    enforce: "post",
    generateBundle(_options, bundle) {
      const index = bundle["index.html"];
      if (index?.type !== "asset") throw new Error("index.html が出力されていません");
      this.emitFile({ type: "asset", fileName: "404.html", source: index.source });
    },
  };
}

export default defineConfig({
  root,
  base: demoBase(process.env.DEMO_BASE_PATH),
  define: {
    "import.meta.env.VITE_REPOSITORY_URL": JSON.stringify(
      `https://github.com/${process.env.GITHUB_REPOSITORY || DEFAULT_REPOSITORY}`,
    ),
  },
  plugins: [replaceServerOnlyModules(), serveAppForUnknownPathsOnGitHubPages()],
  resolve: { conditions: ["demo", ...defaultClientConditions] },
  cacheDir: "../node_modules/.vite-demo",
  optimizeDeps: {
    exclude: ["void", "@void/react"],
    include: ["react", "react-dom/client", "react/jsx-runtime", "sql.js"],
  },
  build: {
    outDir: "dist",
    emptyOutDir: true,
  },
});
