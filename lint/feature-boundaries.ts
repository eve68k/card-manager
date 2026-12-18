import { dirname, join, relative, resolve, sep } from "node:path";
import { defineRule, type ESTree } from "vite-plus/lint/plugins";

const FEATURE_ALIAS = "#features/";
const SHARED_ALIAS = "#shared/";
const SERVER_ENTRY = "server";
const APP_DIRECTORIES = new Set(["pages", "routes", "crons", "middleware"]);
const CLIENT_COMPONENT = /\.[jt]sx$/;
const SERVER_COMPANION = /\.server\.[jt]sx$/;

type Area =
  | { kind: "feature"; name: string }
  | { kind: "shared" }
  | { kind: "app" }
  | { kind: "other" };

type Target =
  | { via: "feature-alias"; name: string; entry: string }
  | { via: "shared-alias" }
  | { via: "relative"; area: Area };

export function projectPath(cwd: string, file: string): string {
  return relative(cwd, resolve(cwd, file)).split(sep).join("/");
}

function areaOf(path: string): Area {
  const [top, second, third] = path.split("/");
  if (top === "src" && second === "features" && third !== undefined)
    return { kind: "feature", name: third };
  if (top === "src" && second === "shared") return { kind: "shared" };
  if (top !== undefined && APP_DIRECTORIES.has(top)) return { kind: "app" };
  return { kind: "other" };
}

function targetOf(specifier: string, importerPath: string): Target | null {
  if (specifier.startsWith(FEATURE_ALIAS)) {
    const [name = "", ...entry] = specifier.slice(FEATURE_ALIAS.length).split("/");
    return { via: "feature-alias", name, entry: entry.join("/") };
  }
  if (specifier.startsWith(SHARED_ALIAS)) return { via: "shared-alias" };
  if (specifier.startsWith(".")) {
    return { via: "relative", area: areaOf(join(dirname(importerPath), specifier)) };
  }
  return null;
}

function isTypeOnly(node: ESTree.ImportDeclaration | ESTree.ExportNamedDeclaration): boolean {
  if (node.type === "ImportDeclaration") {
    if (node.importKind === "type") return true;
    return (
      node.specifiers.length > 0 &&
      node.specifiers.every(
        (specifier) => specifier.type === "ImportSpecifier" && specifier.importKind === "type",
      )
    );
  }
  return node.exportKind === "type";
}

type Problem = { messageId: string; data?: Record<string, string> };

function problemOf(
  importer: Area,
  importerPath: string,
  target: Target,
  typeOnly: boolean,
): Problem | null {
  if (target.via === "feature-alias") {
    if (importer.kind === "shared") return { messageId: "sharedImportsFeature" };
    if (importer.kind === "feature" && importer.name === target.name)
      return { messageId: "ownFeatureAlias", data: { name: target.name } };
    if (target.entry !== "" && target.entry !== SERVER_ENTRY)
      return { messageId: "deepFeatureImport", data: { name: target.name } };
    if (
      target.entry === SERVER_ENTRY &&
      !typeOnly &&
      CLIENT_COMPONENT.test(importerPath) &&
      !SERVER_COMPANION.test(importerPath)
    )
      return { messageId: "serverEntryFromClient", data: { name: target.name } };
    return null;
  }
  if (target.via === "shared-alias") {
    if (importer.kind === "shared") return { messageId: "ownSharedAlias" };
    return null;
  }
  const area = target.area;
  if (area.kind === "feature") {
    if (importer.kind === "shared") return { messageId: "sharedImportsFeature" };
    if (importer.kind === "feature" && importer.name === area.name) return null;
    return { messageId: "relativeIntoFeature", data: { name: area.name } };
  }
  if (area.kind === "shared") {
    if (importer.kind === "shared") return null;
    return { messageId: "relativeIntoShared" };
  }
  if (area.kind === "app" && (importer.kind === "feature" || importer.kind === "shared"))
    return { messageId: "importsApp" };
  return null;
}

export const featureBoundaries = defineRule({
  meta: {
    type: "problem",
    messages: {
      deepFeatureImport:
        "機能の外からは #features/{{name}} (サーバー専用のものは #features/{{name}}/server) だけを import してください。中のファイルが必要なら、その機能の index.ts か server.ts から export してください。",
      ownFeatureAlias:
        "同じ機能 ({{name}}) の中のファイルは、#features/{{name}} ではなく相対パスで import してください。入口を経由すると循環しやすくなるためです。",
      ownSharedAlias:
        "src/shared の中のファイルどうしは、#shared/ ではなく相対パスで import してください。",
      sharedImportsFeature:
        "src/shared から機能 (src/features) を import しないでください。shared は機能を知らない部品だけを置く場所です。機能に依存するなら、その機能の中に置いてください。",
      relativeIntoFeature:
        "機能 {{name}} のファイルを相対パスで import しないでください。#features/{{name}} (サーバー専用のものは #features/{{name}}/server) から import してください。",
      relativeIntoShared:
        "src/shared のファイルは相対パスではなく #shared/ から import してください (例: #shared/ui/Dialog/Dialog.tsx)。",
      importsApp:
        "src/features と src/shared から pages/ routes/ crons/ middleware/ を import しないでください。依存は pages などから機能への一方向にします。",
      serverEntryFromClient:
        "画面の部品 (.tsx) から #features/{{name}}/server を import しないでください。サーバー専用のコードがブラウザに送られます。データはページの .server.ts の loader で読み、props で渡してください。型だけなら import type を使えます。",
    },
  },
  create(context) {
    const importerPath = projectPath(context.cwd, context.filename);
    const importer = areaOf(importerPath);
    const check = (source: ESTree.Node | null | undefined, typeOnly: boolean): void => {
      if (source?.type !== "Literal" || typeof source.value !== "string") return;
      const target = targetOf(source.value, importerPath);
      if (target === null) return;
      const problem = problemOf(importer, importerPath, target, typeOnly);
      if (problem !== null) context.report({ node: source, ...problem });
    };
    return {
      ImportDeclaration(node) {
        check(node.source, isTypeOnly(node));
      },
      ExportNamedDeclaration(node) {
        check(node.source, isTypeOnly(node));
      },
      ExportAllDeclaration(node) {
        check(node.source, node.exportKind === "type");
      },
      ImportExpression(node) {
        check(node.source, false);
      },
    };
  },
});
