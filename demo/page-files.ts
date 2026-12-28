export type PageRoute = { page: string; path: string };

export function pageRoutes(files: readonly string[]): PageRoute[] {
  return files
    .map((file) => file.replace(/^.*\/pages\//, "").replace(/\.tsx$/, ""))
    .filter((page) => page !== "layout" && !page.startsWith("_"))
    .map((page) => ({
      page,
      path: `/${page}`.replace(/\/index$/, "").replace(/\[(\w+)\]/g, ":$1") || "/",
    }))
    .sort((a, b) => dynamicSegments(a.path) - dynamicSegments(b.path));
}

function dynamicSegments(path: string): number {
  return path.split(":").length - 1;
}
