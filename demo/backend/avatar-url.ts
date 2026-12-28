export function serverFetchedAvatarUrl(service: string, handle: string): string | null {
  if (service !== "github") return null;
  return `https://github.com/${encodeURIComponent(handle)}.png?size=96`;
}
