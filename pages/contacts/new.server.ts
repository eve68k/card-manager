import { defineHandler, defineHead, type InferProps } from "void";
import { routeUrl } from "void/routes";
import { refuseCardImageUploadWhenBlocked } from "#features/storage-usage/server";
import { listEvents } from "#features/events/server";
import { createContact } from "../../src/repository";
import { newContactInputSchema } from "../../src/schemas";

export type Props = InferProps<typeof loader>;

export const loader = defineHandler(async () => {
  return { events: await listEvents() };
});

export const action = defineHandler.withValidator({
  body: newContactInputSchema,
})(async (c, { body }) => {
  await refuseCardImageUploadWhenBlocked(body.cardImage, "画像を外すと、登録できます。");
  const id = await createContact(body);
  return c.redirect(routeUrl("/contacts/[id]", { params: { id } }));
});

export const head = defineHead(() => ({ title: "人物を追加" }));
