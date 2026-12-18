import { defineHandler, defineHead, type InferProps } from "void";
import { createEvent, eventInputSchema, listEvents } from "#features/events/server";

export type Props = InferProps<typeof loader>;

export const loader = defineHandler(async () => {
  return { events: await listEvents() };
});

export const action = defineHandler.withValidator({
  body: eventInputSchema,
})(async (_c, { body }) => {
  await createEvent(body);
});

export const head = defineHead(() => ({ title: "イベント" }));
