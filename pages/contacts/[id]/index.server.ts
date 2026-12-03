import { HTTPException } from "hono/http-exception";
import { defineHandler, defineHead, type InferProps } from "void";
import type { PageParams } from "void/routes";
import { cardImageInputSchema } from "../../../src/card-image";
import { deleteCardImage, deleteContact, getContact, saveCardImage } from "../../../src/repository";
import { R2_UPLOADS_BLOCKED_MESSAGE } from "../../../src/r2-usage";
import { loadR2UsageNotices, r2UploadsBlocked } from "../../../src/r2-usage-store";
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
  return { contact, r2Notices: await loadR2UsageNotices() };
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
    if (await r2UploadsBlocked())
      throw new HTTPException(429, { message: R2_UPLOADS_BLOCKED_MESSAGE });
    if (!(await saveCardImage(id, body.image))) throw new HTTPException(404);
  }),
  deleteCardImage: defineHandler(async (c) => {
    await deleteCardImage(contactId(c.req.param() as PageParams<"/contacts/[id]">));
  }),
};

export const head = defineHead<Props>((_c, props) => ({ title: props.contact.name }));
