import { describe, expect, it, vi } from "vite-plus/test";
import {
  type AvatarCache,
  FOUND_TTL_SECONDS,
  fetchAvatar,
  getAvatar,
  hasAvatar,
  MISSING_TTL_SECONDS,
} from "../src/avatar";

const IMAGE = new Uint8Array([1, 2, 3]).buffer;

function imageResponse(contentType = "image/jpeg") {
  return new Response(IMAGE, { headers: { "content-type": contentType } });
}

/** URL ごとに返す応答を決められる fetch のフェイク */
function routedFetcher(routes: Record<string, () => Response | Promise<Response>>) {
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

describe("hasAvatar", () => {
  it("GitHub・Bluesky・X・LinkedInをアバター対応サービスとして扱う", () => {
    for (const service of ["github", "bluesky", "x", "linkedin"]) {
      expect(hasAvatar(service)).toBe(true);
    }
  });

  it("FacebookとWebサイトは対象外にする", () => {
    expect(hasAvatar("facebook")).toBe(false);
    expect(hasAvatar("website")).toBe(false);
  });
});

describe("fetchAvatar", () => {
  it("GitHubは公式のアバターURLから画像を取得する", async () => {
    const fetcher = routedFetcher({ "https://github.com/example.png": () => imageResponse() });
    const result = await fetchAvatar("github", "example", fetcher);
    expect(result).toEqual({ kind: "found", avatar: { body: IMAGE, contentType: "image/jpeg" } });
  });

  it("XとLinkedInはunavatarから取得する", async () => {
    const fetcher = routedFetcher({ "https://unavatar.io/": () => imageResponse("image/png") });
    expect((await fetchAvatar("x", "example", fetcher)).kind).toBe("found");
    expect((await fetchAvatar("linkedin", "example", fetcher)).kind).toBe("found");
    expect(String(fetcher.mock.calls[0]?.[0])).toBe("https://unavatar.io/x/example?fallback=false");
  });

  it("ハンドルをパーセントエンコードして取得元のパスを変えられないようにする", async () => {
    const fetcher = routedFetcher({ "https://": () => imageResponse() });
    await fetchAvatar("github", "../evil", fetcher);
    await fetchAvatar("x", "../evil", fetcher);
    expect(fetcher.mock.calls.map(([url]) => String(url))).toEqual([
      "https://github.com/..%2Fevil.png?size=96",
      "https://unavatar.io/x/..%2Fevil?fallback=false",
    ]);
  });

  it("Blueskyはプロフィールのアバターを取得する", async () => {
    const fetcher = routedFetcher({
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
      const fetcher = routedFetcher({ "https://public.api.bsky.app/": response });
      expect(await fetchAvatar("bluesky", "a", fetcher)).toEqual({ kind: "missing" });
    }
  });

  it("画像が404のときはmissingになる", async () => {
    const fetcher = routedFetcher({
      "https://unavatar.io/": () => new Response(null, { status: 404 }),
    });
    expect(await fetchAvatar("x", "nobody", fetcher)).toEqual({ kind: "missing" });
  });

  it("SVGなど許可していない形式の画像はmissingになる", async () => {
    const fetcher = routedFetcher({ "https://unavatar.io/": () => imageResponse("image/svg+xml") });
    expect(await fetchAvatar("x", "example", fetcher)).toEqual({ kind: "missing" });
  });

  it("通信エラーや5xxのときはerrorになる", async () => {
    const failing = vi.fn<typeof fetch>(async () => {
      throw new TypeError("network error");
    });
    expect(await fetchAvatar("x", "example", failing)).toEqual({
      kind: "error",
      reason: "TypeError",
    });
    const unavailable = routedFetcher({
      "https://unavatar.io/": () => new Response(null, { status: 429 }),
    });
    expect(await fetchAvatar("x", "example", unavailable)).toEqual({
      kind: "error",
      reason: "HTTP 429 from unavatar.io",
    });
  });

  it("対応していないサービスや空のハンドルでは取得しない", async () => {
    const fetcher = vi.fn<typeof fetch>();
    expect(await fetchAvatar("facebook", "example", fetcher)).toEqual({ kind: "missing" });
    expect(await fetchAvatar("github", "", fetcher)).toEqual({ kind: "missing" });
    expect(fetcher).not.toHaveBeenCalled();
  });
});

describe("getAvatar", () => {
  it("取得した画像をキャッシュし、2回目は外部に取りに行かない", async () => {
    const { cache, put } = memoryCache();
    const fetcher = routedFetcher({ "https://unavatar.io/": () => imageResponse() });

    const first = await getAvatar(cache, "x", "example", fetcher);
    const second = await getAvatar(cache, "x", "example", fetcher);

    expect(first).toEqual({ kind: "found", avatar: { body: IMAGE, contentType: "image/jpeg" } });
    expect(second).toEqual(first);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(put.mock.calls[0]?.[2].expirationTtl).toBe(FOUND_TTL_SECONDS);
  });

  it("画像がないという結果もキャッシュし、短い期間で再取得できるようにする", async () => {
    const { cache, put } = memoryCache();
    const fetcher = routedFetcher({
      "https://unavatar.io/": () => new Response(null, { status: 404 }),
    });

    expect(await getAvatar(cache, "x", "nobody", fetcher)).toEqual({ kind: "missing" });
    expect(await getAvatar(cache, "x", "nobody", fetcher)).toEqual({ kind: "missing" });

    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(put.mock.calls[0]?.[2].expirationTtl).toBe(MISSING_TTL_SECONDS);
  });

  it("一時的なエラーはキャッシュせず、次回に再取得する", async () => {
    const { cache, put } = memoryCache();
    const fetcher = routedFetcher({
      "https://unavatar.io/": () => new Response(null, { status: 503 }),
    });

    expect((await getAvatar(cache, "x", "example", fetcher)).kind).toBe("error");
    expect((await getAvatar(cache, "x", "example", fetcher)).kind).toBe("error");

    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(put).not.toHaveBeenCalled();
  });
});
