export function publicPath(appPath: string, base: string = import.meta.env.BASE_URL): string {
  return appPath.startsWith("/") ? base + appPath.slice(1) : appPath;
}

export function appPath(pathOnSite: string, base: string = import.meta.env.BASE_URL): string {
  if (pathOnSite === base.slice(0, -1)) return "/";
  return pathOnSite.startsWith(base) ? `/${pathOnSite.slice(base.length)}` : pathOnSite;
}
