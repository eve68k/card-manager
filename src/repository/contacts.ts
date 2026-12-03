import {
  contactCardImages,
  contactEvents,
  contacts,
  contactTags,
  events,
  socialLinks,
  tags,
} from "@schema";
import {
  and,
  asc,
  type BatchItem,
  count,
  db,
  desc,
  eq,
  exists,
  inArray,
  or,
  sql,
  type SQL,
} from "void/db";
import { storage } from "void/storage";
import { CARD_IMAGE_CONTENT_TYPE, cardImageUrl, newCardImageObjectKey } from "../card-image";
import type { ContactInput, ContactSearch, NewContactInput } from "../schemas";
import { normalizeHandle } from "../social";
import { parseTags } from "../tags";
import { chunkForInClause, chunkRowsForInsert } from "./chunk";
import { contains, runBatch } from "./sql";

export type ContactSummary = Awaited<ReturnType<typeof listContacts>>[number];

export async function listContacts(search: ContactSearch) {
  const conditions: SQL[] = [];

  if (search.q) {
    const keywords = search.q.split(/\s+/).filter(Boolean);
    for (const keyword of keywords) {
      const matched = or(
        contains(contacts.name, keyword),
        contains(contacts.affiliation, keyword),
        contains(contacts.memo, keyword),
        exists(
          db
            .select({ one: sql`1` })
            .from(contactTags)
            .innerJoin(tags, eq(tags.id, contactTags.tagId))
            .where(and(eq(contactTags.contactId, contacts.id), contains(tags.name, keyword))),
        ),
        exists(
          db
            .select({ one: sql`1` })
            .from(socialLinks)
            .where(
              and(eq(socialLinks.contactId, contacts.id), contains(socialLinks.handle, keyword)),
            ),
        ),
        exists(
          db
            .select({ one: sql`1` })
            .from(contactEvents)
            .innerJoin(events, eq(events.id, contactEvents.eventId))
            .where(and(eq(contactEvents.contactId, contacts.id), contains(events.name, keyword))),
        ),
      );
      if (matched) conditions.push(matched);
    }
  }

  if (search.tag) {
    conditions.push(
      exists(
        db
          .select({ one: sql`1` })
          .from(contactTags)
          .innerJoin(tags, eq(tags.id, contactTags.tagId))
          .where(and(eq(contactTags.contactId, contacts.id), eq(tags.name, search.tag))),
      ),
    );
  }

  if (search.event) {
    conditions.push(
      exists(
        db
          .select({ one: sql`1` })
          .from(contactEvents)
          .where(
            and(eq(contactEvents.contactId, contacts.id), eq(contactEvents.eventId, search.event)),
          ),
      ),
    );
  }

  const rows = await db
    .select({
      id: contacts.id,
      name: contacts.name,
      affiliation: contacts.affiliation,
      hasCardImage: sql<boolean>`${exists(
        db
          .select({ one: sql`1` })
          .from(contactCardImages)
          .where(eq(contactCardImages.contactId, contacts.id)),
      )}`.mapWith(Boolean),
    })
    .from(contacts)
    .where(and(...conditions))
    .orderBy(desc(contacts.updatedAt), desc(contacts.id));

  const tagsByContact = new Map<number, string[]>();
  const eventsByContact = new Map<number, string[]>();
  for (const ids of chunkForInClause(rows.map((r) => r.id))) {
    const [tagRows, eventRows] = await Promise.all([
      db
        .select({ contactId: contactTags.contactId, name: tags.name })
        .from(contactTags)
        .innerJoin(tags, eq(tags.id, contactTags.tagId))
        .where(inArray(contactTags.contactId, ids))
        .orderBy(asc(tags.name)),
      db
        .select({ contactId: contactEvents.contactId, name: events.name })
        .from(contactEvents)
        .innerJoin(events, eq(events.id, contactEvents.eventId))
        .where(inArray(contactEvents.contactId, ids))
        .orderBy(sql`${events.date} IS NULL`, desc(events.date), desc(events.id)),
    ]);
    for (const { contactId, name } of tagRows) {
      tagsByContact.set(contactId, [...(tagsByContact.get(contactId) ?? []), name]);
    }
    for (const { contactId, name } of eventRows) {
      eventsByContact.set(contactId, [...(eventsByContact.get(contactId) ?? []), name]);
    }
  }

  return rows.map((row) => ({
    ...row,
    tags: tagsByContact.get(row.id) ?? [],
    events: eventsByContact.get(row.id) ?? [],
  }));
}

export async function getContact(id: number) {
  const [contact] = await db.select().from(contacts).where(eq(contacts.id, id));
  if (!contact) return null;

  const [tagRows, eventRows, linkRows, cardImageRows] = await Promise.all([
    db
      .select({ name: tags.name })
      .from(contactTags)
      .innerJoin(tags, eq(tags.id, contactTags.tagId))
      .where(eq(contactTags.contactId, id))
      .orderBy(asc(tags.name)),
    db
      .select({
        id: events.id,
        name: events.name,
        date: events.date,
        endDate: events.endDate,
        place: events.place,
      })
      .from(contactEvents)
      .innerJoin(events, eq(events.id, contactEvents.eventId))
      .where(eq(contactEvents.contactId, id))
      .orderBy(sql`${events.date} IS NULL`, desc(events.date), desc(events.id)),
    db
      .select({ service: socialLinks.service, handle: socialLinks.handle })
      .from(socialLinks)
      .where(eq(socialLinks.contactId, id))
      .orderBy(asc(socialLinks.id)),
    db
      .select({ objectKey: contactCardImages.objectKey })
      .from(contactCardImages)
      .where(eq(contactCardImages.contactId, id)),
  ]);

  return {
    ...contact,
    tags: tagRows.map((t) => t.name),
    events: eventRows,
    socialLinks: linkRows,
    cardImageUrl: cardImageRows[0] ? cardImageUrl(cardImageRows[0].objectKey) : null,
  };
}

async function ensureTagIds(names: readonly string[]): Promise<number[]> {
  if (names.length === 0) return [];
  const ids: number[] = [];
  for (const part of chunkForInClause(names)) {
    await db
      .insert(tags)
      .values(part.map((name) => ({ name })))
      .onConflictDoNothing();
    const rows = await db.select({ id: tags.id }).from(tags).where(inArray(tags.name, part));
    ids.push(...rows.map((r) => r.id));
  }
  return ids;
}

async function existingEventIds(ids: readonly number[]): Promise<number[]> {
  const unique = [...new Set(ids)];
  const result: number[] = [];
  for (const part of chunkForInClause(unique)) {
    const rows = await db.select({ id: events.id }).from(events).where(inArray(events.id, part));
    result.push(...rows.map((r) => r.id));
  }
  return result;
}

function relationStatements(
  contactId: number,
  input: ContactInput,
  tagIds: readonly number[],
  eventIds: readonly number[],
): BatchItem<"sqlite">[] {
  const statements: BatchItem<"sqlite">[] = [];
  const links = input.socialLinks
    .map((link) => ({ service: link.service, handle: normalizeHandle(link.service, link.handle) }))
    .filter((link) => link.handle !== "");

  for (const rows of chunkRowsForInsert(tagIds.map((tagId) => ({ contactId, tagId })))) {
    statements.push(db.insert(contactTags).values(rows));
  }
  for (const rows of chunkRowsForInsert(eventIds.map((eventId) => ({ contactId, eventId })))) {
    statements.push(db.insert(contactEvents).values(rows));
  }
  for (const rows of chunkRowsForInsert(links.map((link) => ({ contactId, ...link })))) {
    statements.push(db.insert(socialLinks).values(rows));
  }
  return statements;
}

export async function createContact(input: NewContactInput): Promise<number> {
  const [tagIds, eventIds] = await Promise.all([
    ensureTagIds(parseTags(input.tags)),
    existingEventIds(input.eventIds),
  ]);
  const cardImageKey = input.cardImage ? await putCardImage(input.cardImage) : null;
  const [created] = await db
    .insert(contacts)
    .values({ name: input.name, affiliation: input.affiliation, memo: input.memo })
    .returning({ id: contacts.id });
  if (!created) throw new Error("Failed to insert contact");

  await runBatch([
    ...relationStatements(created.id, input, tagIds, eventIds),
    ...(cardImageKey
      ? [db.insert(contactCardImages).values({ contactId: created.id, objectKey: cardImageKey })]
      : []),
  ]);
  return created.id;
}

export async function updateContact(id: number, input: ContactInput): Promise<boolean> {
  const [tagIds, eventIds] = await Promise.all([
    ensureTagIds(parseTags(input.tags)),
    existingEventIds(input.eventIds),
  ]);
  const [updated] = await db
    .update(contacts)
    .set({
      name: input.name,
      affiliation: input.affiliation,
      memo: input.memo,
      updatedAt: sql`(datetime('now'))`,
    })
    .where(eq(contacts.id, id))
    .returning({ id: contacts.id });
  if (!updated) return false;

  await runBatch([
    db.delete(contactTags).where(eq(contactTags.contactId, id)),
    db.delete(contactEvents).where(eq(contactEvents.contactId, id)),
    db.delete(socialLinks).where(eq(socialLinks.contactId, id)),
    ...relationStatements(id, input, tagIds, eventIds),
  ]);
  await deleteUnusedTags();
  return true;
}

export async function deleteContact(id: number): Promise<void> {
  const cardImageKey = await currentCardImageKey(id);
  await db.delete(contacts).where(eq(contacts.id, id));
  await deleteUnusedTags();
  if (cardImageKey) await storage.delete(cardImageKey);
}

async function deleteUnusedTags(): Promise<void> {
  await db
    .delete(tags)
    .where(sql`NOT EXISTS (SELECT 1 FROM ${contactTags} WHERE ${contactTags.tagId} = ${tags.id})`);
}

export async function listTags() {
  return db
    .select({ name: tags.name, count: count(contactTags.contactId) })
    .from(tags)
    .innerJoin(contactTags, eq(contactTags.tagId, tags.id))
    .groupBy(tags.id)
    .orderBy(desc(count(contactTags.contactId)), asc(tags.name));
}

async function putCardImage(image: Uint8Array): Promise<string> {
  const key = newCardImageObjectKey();
  await storage.put(key, image, { httpMetadata: { contentType: CARD_IMAGE_CONTENT_TYPE } });
  return key;
}

async function currentCardImageKey(contactId: number): Promise<string | null> {
  const [row] = await db
    .select({ objectKey: contactCardImages.objectKey })
    .from(contactCardImages)
    .where(eq(contactCardImages.contactId, contactId));
  return row?.objectKey ?? null;
}

export async function saveCardImage(contactId: number, image: Uint8Array): Promise<boolean> {
  const [contact] = await db
    .select({ id: contacts.id })
    .from(contacts)
    .where(eq(contacts.id, contactId));
  if (!contact) return false;
  const previousKey = await currentCardImageKey(contactId);
  const objectKey = await putCardImage(image);
  const updatedAt = sql`(datetime('now'))`;
  await db
    .insert(contactCardImages)
    .values({ contactId, objectKey })
    .onConflictDoUpdate({ target: contactCardImages.contactId, set: { objectKey, updatedAt } });
  if (previousKey) await storage.delete(previousKey);
  return true;
}

export async function deleteCardImage(contactId: number): Promise<void> {
  const [deleted] = await db
    .delete(contactCardImages)
    .where(eq(contactCardImages.contactId, contactId))
    .returning({ objectKey: contactCardImages.objectKey });
  if (deleted) await storage.delete(deleted.objectKey);
}
