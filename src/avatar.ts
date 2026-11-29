import type { SocialService } from "./social";

/** 公式の手段で取れるため、サーバーで取得して KV にキャッシュするサービス */
export const AVATAR_SERVICES = ["github", "bluesky"] as const satisfies readonly SocialService[];

export type AvatarService = (typeof AVATAR_SERVICES)[number];

export function hasAvatar(service: string): service is AvatarService {
  return (AVATAR_SERVICES as readonly string[]).includes(service);
}

/**
 * ブラウザから unavatar を直接読むサービス。
 * unavatar の無料枠は IP ごとに数えられ、Workers から取得すると他の Workers と枠を取り合い得るため、サーバーを経由させない。
 * Facebook は unavatar でも取得できない (403) ため対象外。
 */
export const UNAVATAR_SERVICES = ["x", "linkedin"] as const satisfies readonly SocialService[];

export function usesUnavatar(service: string): boolean {
  return (UNAVATAR_SERVICES as readonly string[]).includes(service);
}

export function unavatarUrl(service: string, handle: string): string | null {
  if (!usesUnavatar(service) || handle === "") return null;
  return `https://unavatar.io/${service}/${encodeURIComponent(handle)}?fallback=false`;
}

const AVATAR_SIZE = 96;
const FETCH_TIMEOUT_MS = 5000;
const MAX_IMAGE_BYTES = 1024 * 1024;
// SVG はスクリプトを含められ、自分のオリジンから配信すると XSS になり得るので許可しない
const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif"];

export const FOUND_TTL_SECONDS = 30 * 24 * 60 * 60;
export const MISSING_TTL_SECONDS = 24 * 60 * 60;

export type Avatar = { body: ArrayBuffer; contentType: string };

/** missing は「相手側に画像がない」、error は「一時的に取れなかった」。error はキャッシュしない */
export type AvatarResult =
  | { kind: "found"; avatar: Avatar }
  | { kind: "missing" }
  | { kind: "error"; reason: string };

function httpError(res: Response, url: string | URL): { kind: "error"; reason: string } {
  return { kind: "error", reason: `HTTP ${res.status} from ${new URL(url).host}` };
}

function thrownError(error: unknown): { kind: "error"; reason: string } {
  return { kind: "error", reason: error instanceof Error ? error.name : "unknown error" };
}

export async function resolveAvatarSource(
  service: AvatarService,
  handle: string,
  fetcher: typeof fetch,
): Promise<{ kind: "url"; url: string } | { kind: "missing" } | { kind: "error"; reason: string }> {
  switch (service) {
    case "github":
      return {
        kind: "url",
        url: `https://github.com/${encodeURIComponent(handle)}.png?size=${AVATAR_SIZE}`,
      };
    case "bluesky":
      return resolveBlueskyAvatar(handle, fetcher);
  }
}

async function resolveBlueskyAvatar(handle: string, fetcher: typeof fetch) {
  const url = new URL("https://public.api.bsky.app/xrpc/app.bsky.actor.getProfile");
  url.searchParams.set("actor", handle);
  try {
    const res = await fetcher(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
    // 存在しないハンドルには 400 が返る
    if (res.status === 400 || res.status === 404) return { kind: "missing" } as const;
    if (!res.ok) return httpError(res, url);
    const profile: unknown = await res.json();
    const avatar = (profile as { avatar?: unknown } | null)?.avatar;
    if (typeof avatar !== "string" || !avatar.startsWith("https://")) {
      return { kind: "missing" } as const;
    }
    return { kind: "url", url: avatar } as const;
  } catch (error) {
    return thrownError(error);
  }
}

export async function fetchAvatar(
  service: string,
  handle: string,
  fetcher: typeof fetch = fetch,
): Promise<AvatarResult> {
  if (!hasAvatar(service) || handle === "") return { kind: "missing" };

  const source = await resolveAvatarSource(service, handle, fetcher);
  if (source.kind !== "url") return source;

  try {
    const res = await fetcher(source.url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
    if (res.status === 404) return { kind: "missing" };
    if (!res.ok) return httpError(res, source.url);

    const contentType = res.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() ?? "";
    if (!ALLOWED_IMAGE_TYPES.includes(contentType)) return { kind: "missing" };

    const body = await res.arrayBuffer();
    if (body.byteLength === 0 || body.byteLength > MAX_IMAGE_BYTES) return { kind: "missing" };
    return { kind: "found", avatar: { body, contentType } };
  } catch (error) {
    return thrownError(error);
  }
}

type CacheMetadata = { contentType: string | null };

/** テストでフェイクに差し替えられるよう、KVNamespace のうち使う部分だけを型にしている */
export type AvatarCache = {
  getWithMetadata(
    key: string,
    type: "arrayBuffer",
  ): Promise<{ value: ArrayBuffer | null; metadata: CacheMetadata | null }>;
  put(
    key: string,
    value: ArrayBuffer,
    options: { expirationTtl: number; metadata: CacheMetadata },
  ): Promise<void>;
};

export function avatarCacheKey(service: string, handle: string): string {
  return `avatar:${service}:${handle}`;
}

export async function getAvatar(
  cache: AvatarCache,
  service: string,
  handle: string,
  fetcher: typeof fetch = fetch,
): Promise<AvatarResult> {
  if (!hasAvatar(service) || handle === "") return { kind: "missing" };

  const key = avatarCacheKey(service, handle);
  const cached = await cache.getWithMetadata(key, "arrayBuffer");
  if (cached.value !== null && cached.metadata) {
    const { contentType } = cached.metadata;
    return contentType === null
      ? { kind: "missing" }
      : { kind: "found", avatar: { body: cached.value, contentType } };
  }

  const result = await fetchAvatar(service, handle, fetcher);
  if (result.kind === "found") {
    await cache.put(key, result.avatar.body, {
      expirationTtl: FOUND_TTL_SECONDS,
      metadata: { contentType: result.avatar.contentType },
    });
  }
  if (result.kind === "missing") {
    await cache.put(key, new ArrayBuffer(0), {
      expirationTtl: MISSING_TTL_SECONDS,
      metadata: { contentType: null },
    });
  }
  return result;
}
