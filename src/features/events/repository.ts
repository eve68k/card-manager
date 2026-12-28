import { contactEvents, events } from "@schema";
import { count, db, desc, eq, sql } from "#backend/db";
import type { EventInput } from "./schemas";

export async function listEvents() {
  return db
    .select({
      id: events.id,
      name: events.name,
      date: events.date,
      endDate: events.endDate,
      place: events.place,
      contactCount: count(contactEvents.contactId),
    })
    .from(events)
    .leftJoin(contactEvents, eq(contactEvents.eventId, events.id))
    .groupBy(events.id)
    .orderBy(sql`${events.date} IS NULL`, desc(events.date), desc(events.id));
}

export async function getEvent(id: number) {
  const [event] = await db.select().from(events).where(eq(events.id, id));
  if (!event) return null;
  return event;
}

export async function createEvent(input: EventInput): Promise<number> {
  const [created] = await db.insert(events).values(input).returning({ id: events.id });
  if (!created) throw new Error("Failed to insert event");
  return created.id;
}

export async function updateEvent(id: number, input: EventInput): Promise<boolean> {
  const [updated] = await db
    .update(events)
    .set({ ...input, updatedAt: sql`(datetime('now'))` })
    .where(eq(events.id, id))
    .returning({ id: events.id });
  return updated !== undefined;
}

export async function deleteEvent(id: number): Promise<void> {
  await db.delete(events).where(eq(events.id, id));
}
