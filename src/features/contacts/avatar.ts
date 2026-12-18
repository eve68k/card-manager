import type { SocialService } from "./social";

export const SERVER_FETCHED_AVATAR_SERVICES = [
  "github",
  "bluesky",
] as const satisfies readonly SocialService[];

export type ServerFetchedAvatarService = (typeof SERVER_FETCHED_AVATAR_SERVICES)[number];

export function isServerFetchedAvatarService(
  service: string,
): service is ServerFetchedAvatarService {
  return (SERVER_FETCHED_AVATAR_SERVICES as readonly string[]).includes(service);
}

export const UNAVATAR_SERVICES = ["x", "linkedin"] as const satisfies readonly SocialService[];

export function usesUnavatar(service: string): boolean {
  return (UNAVATAR_SERVICES as readonly string[]).includes(service);
}

export function unavatarUrl(service: string, handle: string): string | null {
  if (!usesUnavatar(service) || handle === "") return null;
  return `https://unavatar.io/${service}/${encodeURIComponent(handle)}?fallback=false`;
}

const AVATAR_SIZE = 96;
const BLUESKY_UNKNOWN_HANDLE_STATUSES = [400, 404];
const FETCH_TIMEOUT_MS = 5000;
const MAX_IMAGE_BYTES = 1024 * 1024;
const RASTER_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif"];

export const FOUND_TTL_SECONDS = 30 * 24 * 60 * 60;
export const NOT_FOUND_TTL_SECONDS = 24 * 60 * 60;

export type Avatar = { body: ArrayBuffer; contentType: string };

export class AvatarFetchError extends Error {
  override name = "AvatarFetchError";
  readonly service: ServerFetchedAvatarService;
  readonly reason: string;

  constructor(service: ServerFetchedAvatarService, reason: string) {
    super(`${service}: ${reason}`);
    this.service = service;
    this.reason = reason;
  }
}

type TemporaryFailure = { kind: "temporary-failure"; error: AvatarFetchError };

export type AvatarResult =
  | { kind: "found"; avatar: Avatar }
  | { kind: "not-found" }
  | TemporaryFailure;

function httpError(
  service: ServerFetchedAvatarService,
  res: Response,
  url: string | URL,
): TemporaryFailure {
  return {
    kind: "temporary-failure",
    error: new AvatarFetchError(service, `HTTP ${res.status} from ${new URL(url).host}`),
  };
}

function thrownError(service: ServerFetchedAvatarService, error: unknown): TemporaryFailure {
  return {
    kind: "temporary-failure",
    error: new AvatarFetchError(service, error instanceof Error ? error.name : "unknown error"),
  };
}

export async function resolveAvatarSource(
  service: ServerFetchedAvatarService,
  handle: string,
  fetcher: typeof fetch,
): Promise<{ kind: "url"; url: string } | { kind: "not-found" } | TemporaryFailure> {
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
    if (BLUESKY_UNKNOWN_HANDLE_STATUSES.includes(res.status)) return { kind: "not-found" } as const;
    if (!res.ok) return httpError("bluesky", res, url);
    const profile: unknown = await res.json();
    const avatar = (profile as { avatar?: unknown } | null)?.avatar;
    if (typeof avatar !== "string" || !avatar.startsWith("https://")) {
      return { kind: "not-found" } as const;
    }
    return { kind: "url", url: avatar } as const;
  } catch (error) {
    return thrownError("bluesky", error);
  }
}

export async function fetchAvatar(
  service: string,
  handle: string,
  fetcher: typeof fetch = fetch,
): Promise<AvatarResult> {
  if (!isServerFetchedAvatarService(service) || handle === "") return { kind: "not-found" };

  const source = await resolveAvatarSource(service, handle, fetcher);
  if (source.kind !== "url") return source;

  try {
    const res = await fetcher(source.url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
    if (res.status === 404) return { kind: "not-found" };
    if (!res.ok) return httpError(service, res, source.url);

    const contentType = res.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() ?? "";
    if (!RASTER_IMAGE_TYPES.includes(contentType)) return { kind: "not-found" };

    const body = await res.arrayBuffer();
    if (body.byteLength === 0 || body.byteLength > MAX_IMAGE_BYTES) return { kind: "not-found" };
    return { kind: "found", avatar: { body, contentType } };
  } catch (error) {
    return thrownError(service, error);
  }
}

type CacheMetadata = { contentType: string | null };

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
  if (!isServerFetchedAvatarService(service) || handle === "") return { kind: "not-found" };

  const key = avatarCacheKey(service, handle);
  const cached = await cache.getWithMetadata(key, "arrayBuffer");
  if (cached.value !== null && cached.metadata) {
    const { contentType } = cached.metadata;
    return contentType === null
      ? { kind: "not-found" }
      : { kind: "found", avatar: { body: cached.value, contentType } };
  }

  const result = await fetchAvatar(service, handle, fetcher);
  if (result.kind === "found") {
    await cache.put(key, result.avatar.body, {
      expirationTtl: FOUND_TTL_SECONDS,
      metadata: { contentType: result.avatar.contentType },
    });
  }
  if (result.kind === "not-found") {
    await cache.put(key, new ArrayBuffer(0), {
      expirationTtl: NOT_FOUND_TTL_SECONDS,
      metadata: { contentType: null },
    });
  }
  return result;
}

export const AVATAR_CACHE_CONTROL = {
  found: "private, max-age=86400",
  "not-found": "private, max-age=3600",
  "temporary-failure": "no-store",
} as const satisfies Record<AvatarResult["kind"], string>;
