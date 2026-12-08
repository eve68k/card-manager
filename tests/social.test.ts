import { describe, expect, it } from "vite-plus/test";
import { unavatarUrl } from "../src/avatar";
import {
  displayHandle,
  normalizeHandle,
  normalizeSocialLink,
  socialLabel,
  socialUrl,
  supportedSocialLinks,
} from "../src/social";

describe("normalizeHandle", () => {
  it("先頭の@を取り除く", () => {
    expect(normalizeHandle("x", "@example")).toBe("example");
  });

  it("貼り付けられたプロフィールURLからハンドルを取り出す", () => {
    expect(normalizeHandle("x", "https://x.com/example?s=20")).toBe("example");
    expect(normalizeHandle("github", "https://github.com/example/repo")).toBe("example");
    expect(normalizeHandle("bluesky", "https://bsky.app/profile/example.bsky.social")).toBe(
      "example.bsky.social",
    );
  });

  it("XではtwitterのURLも受け付ける", () => {
    expect(normalizeHandle("x", "https://twitter.com/example")).toBe("example");
  });

  it("wwwの有無にかかわらずURLを受け付ける", () => {
    expect(normalizeHandle("facebook", "facebook.com/example")).toBe("example");
    expect(normalizeHandle("facebook", "https://www.facebook.com/example")).toBe("example");
  });

  it("LinkedInでは国別やモバイル版のサブドメインのURLからもIDを取り出す", () => {
    for (const input of [
      "https://jp.linkedin.com/in/example-123",
      "https://jp.linkedin.com/in/example-123/?originalSubdomain=jp",
      "jp.linkedin.com/in/example-123",
      "https://m.linkedin.com/in/example-123",
      "https://www.linkedin.com/in/example-123/",
      "https://linkedin.com/in/example-123",
    ]) {
      expect(normalizeHandle("linkedin", input)).toBe("example-123");
    }
  });

  it("LinkedInではIDだけの入力も受け付ける", () => {
    expect(normalizeHandle("linkedin", "example-123")).toBe("example-123");
    expect(normalizeHandle("linkedin", "@example-123")).toBe("example-123");
  });

  it("LinkedInに似た別のドメインのURLからはIDを取り出さない", () => {
    for (const input of [
      "https://jp.evil-linkedin.com/in/example",
      "https://jp.linkedin.com.evil.example/in/example",
    ]) {
      expect(normalizeHandle("linkedin", input)).toBe(input);
    }
  });

  it("URLの中でエンコードされた日本語のIDは、元の文字に戻す", () => {
    const url = `https://jp.linkedin.com/in/${encodeURIComponent("花子-例")}`;
    expect(normalizeHandle("linkedin", url)).toBe("花子-例");
    expect(socialUrl("linkedin", normalizeHandle("linkedin", url))).toBe(
      `https://www.linkedin.com/in/${encodeURIComponent("花子-例")}`,
    );
  });

  it("エンコードされたままのIDだけの値も、元の文字に戻す", () => {
    expect(normalizeHandle("linkedin", encodeURIComponent("花子-例"))).toBe("花子-例");
  });

  it("URLのエンコードが壊れていても、エラーにせずそのまま保持する", () => {
    expect(normalizeHandle("linkedin", "https://jp.linkedin.com/in/example%E5")).toBe("example%E5");
  });

  it("Webサイトの値は前後の空白以外そのまま保持する", () => {
    expect(normalizeHandle("website", "  https://example.com/about  ")).toBe(
      "https://example.com/about",
    );
  });
});

describe("normalizeSocialLink", () => {
  it("URLのまま保存されたLinkedInも、表示・リンク先・アイコンが正しいIDになる", () => {
    const { service, handle } = normalizeSocialLink({
      service: "linkedin",
      handle: "https://jp.linkedin.com/in/example-123",
    });
    expect(displayHandle(service, handle)).toBe("@example-123");
    expect(socialUrl(service, handle)).toBe("https://www.linkedin.com/in/example-123");
    expect(unavatarUrl(service, handle)).toBe(
      "https://unavatar.io/linkedin/example-123?fallback=false",
    );
  });

  it("対応していないサービスのリンクは変えない", () => {
    const link = { service: "myspace", handle: "@tom" };
    expect(normalizeSocialLink(link)).toEqual(link);
  });
});

describe("socialUrl", () => {
  it("対応サービスではプロフィールURLを組み立てる", () => {
    expect(socialUrl("x", "example")).toBe("https://x.com/example");
    expect(socialUrl("linkedin", "example")).toBe("https://www.linkedin.com/in/example");
  });

  it("ハンドルをパーセントエンコードしてパスを変えられないようにする", () => {
    expect(socialUrl("github", "../evil")).toBe("https://github.com/..%2Fevil");
  });

  it("スキームのないWebサイトにはhttpsを補う", () => {
    expect(socialUrl("website", "example.com")).toBe("https://example.com/");
  });

  it("Webサイトでは危険なスキームのURLを返さない", () => {
    for (const input of ["javascript:alert(1)", "data:text/html,hi", "JAVASCRIPT://x"]) {
      const url = socialUrl("website", input);
      expect(url === null || url.startsWith("https://")).toBe(true);
    }
  });

  it("対応していないサービスではnullを返す", () => {
    expect(socialUrl("myspace", "example")).toBeNull();
  });
});

describe("表示用ヘルパー", () => {
  it("ハンドルは@付き、Webサイトはスキームなしで表示する", () => {
    expect(displayHandle("x", "example")).toBe("@example");
    expect(displayHandle("website", "https://example.com")).toBe("example.com");
  });

  it("対応していないサービスはIDをそのままラベルにする", () => {
    expect(socialLabel("github")).toBe("GitHub");
    expect(socialLabel("myspace")).toBe("myspace");
  });
});

describe("supportedSocialLinks", () => {
  it("対応サービスから外れたリンクが保存されていても、編集画面に出さない", () => {
    expect(
      supportedSocialLinks([
        { service: "github", handle: "octocat" },
        { service: "myspace", handle: "tom" },
      ]),
    ).toEqual([{ service: "github", handle: "octocat" }]);
  });
});
