import { describe, expect, it, vi } from "vite-plus/test";
import {
  AVATAR_CACHE_CONTROL,
  type AvatarCache,
  FOUND_TTL_SECONDS,
  fetchAvatar,
  getAvatar,
  isServerFetchedAvatarService,
  unavatarUrl,
  usesUnavatar,
  NOT_FOUND_TTL_SECONDS,
} from "../src/avatar";

const IMAGE = new Uint8Array([1, 2, 3]).buffer;

function imageResponse(contentType = "image/jpeg") {
  return new Response(IMAGE, { headers: { "content-type": contentType } });
}

function fakeFetchByUrlPrefix(routes: Record<string, () => Response | Promise<Response>>) {
  return vi.fn<typeof fetch>(async (input) => {
    const url = String(input);
    const entry = Object.entries(routes).find(([prefix]) => url.startsWith(prefix));
    if (!entry) throw new Error(`unexpected fetch: ${url}`);
    return entry[1]();
  });
}

function memoryCache() {
  const store = new Map<string, { value: ArrayBuffer; metadata: { contentType: string | null } }>();
  const put = vi.fn<AvatarCache["put"]>(async (key, value, { metadata }) => {
    store.set(key, { value, metadata });
  });
  const cache: AvatarCache = {
    async getWithMetadata(key) {
      const entry = store.get(key);
      return entry ?? { value: null, metadata: null };
    },
    put,
  };
  return { cache, put };
}

describe("isServerFetchedAvatarService", () => {
  it("GitHubとBlueskyだけをサーバーで取得するサービスとして扱う", () => {
    expect(isServerFetchedAvatarService("github")).toBe(true);
    expect(isServerFetchedAvatarService("bluesky")).toBe(true);
    for (const service of ["x", "linkedin", "facebook", "website"]) {
      expect(isServerFetchedAvatarService(service)).toBe(false);
    }
  });
});

describe("unavatarUrl", () => {
  it("XとLinkedInはブラウザから読むunavatarのURLを返す", () => {
    expect(unavatarUrl("x", "example")).toBe("https://unavatar.io/x/example?fallback=false");
    expect(unavatarUrl("linkedin", "example")).toBe(
      "https://unavatar.io/linkedin/example?fallback=false",
    );
    expect(usesUnavatar("x")).toBe(true);
  });

  it("ハンドルをパーセントエンコードしてパスを変えられないようにする", () => {
    expect(unavatarUrl("x", "../evil")).toBe("https://unavatar.io/x/..%2Fevil?fallback=false");
  });

  it("unavatarを使わないサービスや空のハンドルではnullを返す", () => {
    expect(unavatarUrl("github", "example")).toBeNull();
    expect(unavatarUrl("facebook", "example")).toBeNull();
    expect(unavatarUrl("x", "")).toBeNull();
    expect(usesUnavatar("github")).toBe(false);
  });
});

describe("fetchAvatar", () => {
  it("GitHubは公式のアバターURLから画像を取得する", async () => {
    const fetcher = fakeFetchByUrlPrefix({
      "https://github.com/example.png": () => imageResponse(),
    });
    const result = await fetchAvatar("github", "example", fetcher);
    expect(result).toEqual({ kind: "found", avatar: { body: IMAGE, contentType: "image/jpeg" } });
  });

  it("ハンドルをパーセントエンコードして取得元のパスを変えられないようにする", async () => {
    const fetcher = fakeFetchByUrlPrefix({ "https://": () => imageResponse() });
    await fetchAvatar("github", "../evil", fetcher);
    expect(String(fetcher.mock.calls[0]?.[0])).toBe("https://github.com/..%2Fevil.png?size=96");
  });

  it("Blueskyはプロフィールのアバターを取得する", async () => {
    const fetcher = fakeFetchByUrlPrefix({
      "https://public.api.bsky.app/": () =>
        Response.json({ avatar: "https://cdn.bsky.app/img/avatar/example.jpg" }),
      "https://cdn.bsky.app/": () => imageResponse("image/webp"),
    });
    const result = await fetchAvatar("bluesky", "example.bsky.social", fetcher);
    expect(result.kind).toBe("found");
    const profileUrl = new URL(String(fetcher.mock.calls[0]?.[0]));
    expect(profileUrl.searchParams.get("actor")).toBe("example.bsky.social");
  });

  it("Blueskyでアバター未設定・存在しないハンドル・https以外のURLのときはmissingになる", async () => {
    for (const response of [
      () => Response.json({}),
      () => Response.json({ error: "InvalidRequest" }, { status: 400 }),
      () => Response.json({ avatar: "javascript:alert(1)" }),
    ]) {
      const fetcher = fakeFetchByUrlPrefix({ "https://public.api.bsky.app/": response });
      expect(await fetchAvatar("bluesky", "a", fetcher)).toEqual({ kind: "not-found" });
    }
  });

  it("画像が404のときはmissingになる", async () => {
    const fetcher = fakeFetchByUrlPrefix({
      "https://github.com/": () => new Response(null, { status: 404 }),
    });
    expect(await fetchAvatar("github", "nobody", fetcher)).toEqual({ kind: "not-found" });
  });

  it("SVGなど許可していない形式の画像はmissingになる", async () => {
    const fetcher = fakeFetchByUrlPrefix({
      "https://github.com/": () => imageResponse("image/svg+xml"),
    });
    expect(await fetchAvatar("github", "example", fetcher)).toEqual({ kind: "not-found" });
  });

  it("通信エラーや5xxのときは、サービスと原因を持つAvatarFetchErrorを返す", async () => {
    const failing = vi.fn<typeof fetch>(async () => {
      throw new TypeError("network error");
    });
    const thrown = await fetchAvatar("github", "example", failing);
    expect(thrown.kind).toBe("temporary-failure");
    expect(thrown.kind === "temporary-failure" && thrown.error).toMatchObject({
      name: "AvatarFetchError",
      service: "github",
      reason: "TypeError",
      message: "github: TypeError",
    });

    const unavailable = fakeFetchByUrlPrefix({
      "https://public.api.bsky.app/": () => new Response(null, { status: 503 }),
    });
    const http = await fetchAvatar("bluesky", "example.bsky.social", unavailable);
    expect(http.kind === "temporary-failure" && http.error).toMatchObject({
      service: "bluesky",
      message: "bluesky: HTTP 503 from public.api.bsky.app",
    });
  });

  it("取得失敗のエラーには、ログに残しても名刺の人を特定できないようハンドルを含めない", async () => {
    const handle = "private-handle";
    const failures: Array<typeof fetch> = [
      vi.fn<typeof fetch>(async (input) => {
        throw new TypeError(`could not reach ${String(input)}`);
      }),
      vi.fn<typeof fetch>(async () => new Response(null, { status: 500 })),
    ];
    for (const service of ["github", "bluesky"]) {
      for (const fetcher of failures) {
        const result = await fetchAvatar(service, handle, fetcher);
        expect(result.kind).toBe("temporary-failure");
        if (result.kind !== "temporary-failure") continue;
        expect(result.error.message).not.toContain(handle);
        expect(result.error.stack).not.toContain(handle);
        expect(JSON.stringify(result.error)).not.toContain(handle);
      }
    }
  });

  it("対応していないサービスや空のハンドルでは取得しない", async () => {
    const fetcher = vi.fn<typeof fetch>();
    expect(await fetchAvatar("facebook", "example", fetcher)).toEqual({ kind: "not-found" });
    expect(await fetchAvatar("x", "example", fetcher)).toEqual({ kind: "not-found" });
    expect(await fetchAvatar("github", "", fetcher)).toEqual({ kind: "not-found" });
    expect(fetcher).not.toHaveBeenCalled();
  });
});

describe("getAvatar", () => {
  it("取得した画像をキャッシュし、2回目は外部に取りに行かない", async () => {
    const { cache, put } = memoryCache();
    const fetcher = fakeFetchByUrlPrefix({ "https://github.com/": () => imageResponse() });

    const first = await getAvatar(cache, "github", "example", fetcher);
    const second = await getAvatar(cache, "github", "example", fetcher);

    expect(first).toEqual({ kind: "found", avatar: { body: IMAGE, contentType: "image/jpeg" } });
    expect(second).toEqual(first);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(put.mock.calls[0]?.[2].expirationTtl).toBe(FOUND_TTL_SECONDS);
  });

  it("画像がないという結果もキャッシュし、短い期間で再取得できるようにする", async () => {
    const { cache, put } = memoryCache();
    const fetcher = fakeFetchByUrlPrefix({
      "https://github.com/": () => new Response(null, { status: 404 }),
    });

    expect(await getAvatar(cache, "github", "nobody", fetcher)).toEqual({ kind: "not-found" });
    expect(await getAvatar(cache, "github", "nobody", fetcher)).toEqual({ kind: "not-found" });

    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(put.mock.calls[0]?.[2].expirationTtl).toBe(NOT_FOUND_TTL_SECONDS);
  });

  it("一時的なエラーはキャッシュせず、次回に再取得する", async () => {
    const { cache, put } = memoryCache();
    const fetcher = fakeFetchByUrlPrefix({
      "https://github.com/": () => new Response(null, { status: 503 }),
    });

    expect((await getAvatar(cache, "github", "example", fetcher)).kind).toBe("temporary-failure");
    expect((await getAvatar(cache, "github", "example", fetcher)).kind).toBe("temporary-failure");

    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(put).not.toHaveBeenCalled();
  });
});

describe("AVATAR_CACHE_CONTROL", () => {
  it("Accessの内側の応答なので、共有キャッシュには載せずブラウザにだけ持たせる", () => {
    expect(AVATAR_CACHE_CONTROL.found).toMatch(/^private,/);
    expect(AVATAR_CACHE_CONTROL["not-found"]).toMatch(/^private,/);
  });

  it("一時的な失敗はブラウザに覚えさせず、再読み込みで取り直せるようにする", () => {
    expect(AVATAR_CACHE_CONTROL["temporary-failure"]).toBe("no-store");
  });
});
