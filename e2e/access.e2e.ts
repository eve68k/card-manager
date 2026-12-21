import { expect, test } from "@playwright/test";

const FORGED_ACCESS_JWT = {
  "Cf-Access-Jwt-Assertion":
    "eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9.eyJlbWFpbCI6ImF0dGFja2VyQGV4YW1wbGUuY29tIn0.c2lnbmF0dXJl",
};

for (const path of ["/", "/contacts/1", "/events", "/avatars/github/octocat"]) {
  test(`Access の署名が正しくないトークンで ${path} を開くと 401 で拒否する`, async ({
    request,
  }) => {
    const response = await request.get(path, { headers: FORGED_ACCESS_JWT, maxRedirects: 0 });
    expect(response.status()).toBe(401);
  });
}

test("Access の署名が正しくないトークンでは名刺の読み取り API を使えない", async ({ request }) => {
  const response = await request.post("/api/card-ocr", {
    headers: FORGED_ACCESS_JWT,
    multipart: { image: { name: "card.jpg", mimeType: "image/jpeg", buffer: Buffer.from([]) } },
  });
  expect(response.status()).toBe(401);
});

test("Access の署名が正しくないトークンではイベントを作れない", async ({ request }) => {
  const response = await request.post("/events", {
    headers: { ...FORGED_ACCESS_JWT, "content-type": "application/json" },
    data: { name: "なりすましのイベント" },
    maxRedirects: 0,
  });
  expect(response.status()).toBe(401);
});
