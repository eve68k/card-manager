import { Hono, type Context } from "hono";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import {
  R2_FREE_TIER,
  R2_UPLOADS_BLOCKED_MESSAGE,
  type R2UsageSnapshot,
} from "#features/storage-usage/server";

const kvValues = vi.hoisted(() => new Map<string, unknown>());
const createContact = vi.hoisted(() => vi.fn(async () => 7));
const updateContact = vi.hoisted(() => vi.fn(async () => true));

vi.mock("void/kv", () => ({ kv: { get: async (key: string) => kvValues.get(key) ?? null } }));
vi.mock("void/routes", () => ({
  routeUrl: (_path: string, { params }: { params: { id: number } }) => `/contacts/${params.id}`,
}));
vi.mock("../src/features/contacts/repository", () => ({
  createContact,
  updateContact,
  getContact: async () => null,
}));
vi.mock("#features/events/server", () => ({ listEvents: async () => [] }));

const { action: register } = await import("../pages/contacts/new.server");
const { action: edit } = await import("../pages/contacts/[id]/edit.server");

const JPEG = `data:image/jpeg;base64,${btoa(String.fromCharCode(0xff, 0xd8, 0xff, 0xe0))}`;

function usageAt(ratio: number): R2UsageSnapshot {
  return {
    checkedAt: new Date().toISOString(),
    usage: {
      storageBytes: R2_FREE_TIER.storageBytes * ratio,
      classAOperations: 0,
      classBOperations: 0,
    },
    thresholds: { warnRatio: 0.8, blockRatio: 0.95 },
  };
}

type CloudHandler = (c: Parameters<typeof register>[0]) => unknown;

function mount(handler: CloudHandler) {
  return async (c: Context) => (await handler(c as never)) as Response;
}

const app = new Hono();
app.post("/contacts/new", mount(register));
app.post("/contacts/:id/edit", mount(edit));

function post(path: string, cardImage: string) {
  return app.request(path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      name: "山田 花子",
      affiliation: "",
      memo: "",
      tags: "",
      eventIds: [],
      socialLinks: [],
      cardImage,
    }),
  });
}

beforeEach(() => {
  kvValues.clear();
  createContact.mockClear();
  updateContact.mockClear();
});

describe("停止ライン以上のときの人物の新規登録", () => {
  beforeEach(() => {
    kvValues.set("r2-usage", usageAt(0.95));
  });

  it("名刺の画像を付けると断り、人物も画像も保存しない", async () => {
    const response = await post("/contacts/new", JPEG);

    expect(response.status).toBe(429);
    expect(await response.text()).toBe(
      `${R2_UPLOADS_BLOCKED_MESSAGE}。画像を外すと、登録できます。`,
    );
    expect(createContact).not.toHaveBeenCalled();
  });

  it("名刺の画像を付けなければ登録できる", async () => {
    const response = await post("/contacts/new", "");

    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe("/contacts/7");
    expect(createContact).toHaveBeenCalledWith(expect.objectContaining({ cardImage: null }));
  });
});

describe("停止ライン未満のときの人物の新規登録", () => {
  beforeEach(() => {
    kvValues.set("r2-usage", usageAt(0.94));
  });

  it("名刺の画像を付けても登録できる", async () => {
    const response = await post("/contacts/new", JPEG);

    expect(response.status).toBe(302);
    expect(createContact).toHaveBeenCalledWith(
      expect.objectContaining({ cardImage: expect.any(Uint8Array) }),
    );
  });

  it("名刺の画像を付けなくても登録できる", async () => {
    const response = await post("/contacts/new", "");

    expect(response.status).toBe(302);
    expect(createContact).toHaveBeenCalledWith(expect.objectContaining({ cardImage: null }));
  });
});

describe("停止ライン以上のときの人物の編集", () => {
  beforeEach(() => {
    kvValues.set("r2-usage", usageAt(0.95));
  });

  it("新しい名刺の画像を付けると断り、保存しない", async () => {
    const response = await post("/contacts/7/edit", JPEG);

    expect(response.status).toBe(429);
    expect(await response.text()).toBe(
      `${R2_UPLOADS_BLOCKED_MESSAGE}。新しい画像を取り消すと、ほかの変更は保存できます。`,
    );
    expect(updateContact).not.toHaveBeenCalled();
  });

  it("名刺の画像の削除は保存できる", async () => {
    const response = await post("/contacts/7/edit", "delete");

    expect(response.status).toBe(302);
    expect(updateContact).toHaveBeenCalledWith(7, expect.objectContaining({ cardImage: "delete" }));
  });
});
