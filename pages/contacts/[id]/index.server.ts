import { HTTPException } from "hono/http-exception";
import { defineHandler, defineHead, type InferProps } from "void";
import { kv } from "void/kv";
import type { PageParams } from "void/routes";
import { cardImageInputSchema } from "../../../src/card-image";
import { deleteCardImage, deleteContact, getContact, saveCardImage } from "../../../src/repository";
import { R2_UPLOADS_BLOCKED_MESSAGE, R2_USAGE_KV_KEY, uploadsBlocked } from "../../../src/r2-usage";
import { idParamSchema } from "../../../src/schemas";

export type Props = InferProps<typeof loader>;

function contactId(params: PageParams<"/contacts/[id]">): number {
  const parsed = idParamSchema.safeParse(params.id);
  if (!parsed.success) throw new HTTPException(404);
  return parsed.data;
}

export const loader = defineHandler(async (c) => {
  const contact = await getContact(contactId(c.req.param() as PageParams<"/contacts/[id]">));
  if (!contact) throw new HTTPException(404);
  return { contact };
});

export const actions = {
  delete: defineHandler(async (c) => {
    await deleteContact(contactId(c.req.param() as PageParams<"/contacts/[id]">));
    return c.redirect("/");
  }),
  saveCardImage: defineHandler.withValidator({
    body: cardImageInputSchema,
  })(async (c, { body }) => {
    const id = contactId(c.req.param() as PageParams<"/contacts/[id]">);
    if (uploadsBlocked(await kv.get(R2_USAGE_KV_KEY), new Date()))
      throw new HTTPException(429, { message: R2_UPLOADS_BLOCKED_MESSAGE });
    if (!(await saveCardImage(id, body.image))) throw new HTTPException(404);
  }),
  deleteCardImage: defineHandler(async (c) => {
    await deleteCardImage(contactId(c.req.param() as PageParams<"/contacts/[id]">));
  }),
};

export const head = defineHead<Props>((_c, props) => ({ title: props.contact.name }));
