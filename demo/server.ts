import { Hono, type Context } from "hono";
import { HTTPException } from "hono/http-exception";
import { withRuntimeEnv } from "void/_env";
import type { Bindings } from "./bindings/index.ts";
import { pageRoutes } from "./page-files.ts";
import { readSampleCard } from "./sample-card-reading.ts";
import shareUsageNotices from "../middleware/01.r2-usage.ts";
import { GET as getCardImage } from "../routes/card-images/[file].ts";

type Handler = (c: Context) => unknown;

type PageServer = {
  loader?: Handler;
  action?: Handler;
  actions?: Record<string, Handler>;
  head?: (c: Context, props: unknown) => { title?: string };
};

type ValidationFailure = { issues?: { issues: { path?: string; message: string }[] }[] };

export type PageData = {
  page: string;
  title: string;
  props: Record<string, unknown>;
  params: Record<string, string>;
  shared: Record<string, unknown>;
};

const pageServers = import.meta.glob<PageServer>("../pages/**/*.server.ts", { eager: true });
const pageFiles = Object.keys(import.meta.glob("../pages/**/*.tsx"));

function fieldErrors({ issues = [] }: ValidationFailure): Record<string, string> {
  return Object.fromEntries(
    issues.flatMap((slot) => slot.issues.map(({ path, message }) => [path ?? "", message])),
  );
}

function pageHandler(page: string, server: PageServer): Handler {
  return async (c) => {
    const result = await server.loader?.(c);
    if (result instanceof Response && !result.ok) return result;
    const props = (result instanceof Response ? await result.json() : result) ?? {};
    return c.json({
      page,
      title: server.head?.(c, props).title ?? "",
      props,
      params: c.req.param(),
      shared: c.get("shared"),
    });
  };
}

function actionHandler(server: PageServer): Handler {
  return async (c) => {
    const name = Object.keys(server.actions ?? {}).find((key) => c.req.query(key) !== undefined);
    const action = name === undefined ? server.action : server.actions?.[name];
    if (!action) throw new HTTPException(405);
    const result = await action(c);
    if (!(result instanceof Response)) return c.body(null, 204);
    if (result.status !== 400) return result;
    return c.json({ errors: fieldErrors((await result.json()) as ValidationFailure) }, 422);
  };
}

export function createDemoServer(bindings: Bindings) {
  const app = new Hono();
  app.use(shareUsageNotices as never);
  app.get("/card-images/:file", getCardImage as never);
  app.post("/api/card-ocr", async (c) => c.json(await readSampleCard()));
  for (const { page, path } of pageRoutes(pageFiles)) {
    const server = pageServers[`../pages/${page}.server.ts`] ?? {};
    app.get(path, pageHandler(page, server) as never);
    app.post(path, actionHandler(server) as never);
  }
  app.notFound((c) => c.json({ message: "Not Found" }, 404));
  app.onError((error, c) => {
    if (error instanceof HTTPException) return c.json({ message: error.message }, error.status);
    console.error(error);
    return c.json({ message: "Internal Server Error" }, 500);
  });

  return async function handle(request: Request): Promise<Response> {
    const response = await withRuntimeEnv(bindings.env, async () => app.fetch(request));
    if (request.method !== "GET") await bindings.save();
    return response;
  };
}

export type DemoServer = ReturnType<typeof createDemoServer>;
