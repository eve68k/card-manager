import { z } from "zod";
import {
  CARD_IMAGE_DELETION,
  CARD_IMAGE_UNREADABLE_MESSAGE,
  cardImageSchema,
} from "#features/card-image/server";
import { SOCIAL_SERVICE_IDS } from "./social";

export const contactInputSchema = z.object({
  name: z.string().trim().min(1, "名前を入力してください").max(100),
  affiliation: z.string().trim().max(200),
  memo: z.string().trim().max(5000),
  tags: z.string().max(500),
  eventIds: z.array(z.number().int().positive()).max(100),
  socialLinks: z
    .array(
      z.object({
        service: z.enum(SOCIAL_SERVICE_IDS),
        handle: z.string().trim().max(300),
      }),
    )
    .max(20),
});

export type ContactInput = z.infer<typeof contactInputSchema>;

const noCardImage = z.literal("").transform(() => null);

export const newContactInputSchema = contactInputSchema.extend({
  cardImage: z.union([noCardImage, cardImageSchema], CARD_IMAGE_UNREADABLE_MESSAGE),
});

export type NewContactInput = z.infer<typeof newContactInputSchema>;

export const editContactInputSchema = contactInputSchema.extend({
  cardImage: z.union(
    [noCardImage, z.literal(CARD_IMAGE_DELETION), cardImageSchema],
    CARD_IMAGE_UNREADABLE_MESSAGE,
  ),
});

export type EditContactInput = z.infer<typeof editContactInputSchema>;

export const contactSearchSchema = z.object({
  q: z.string().trim().max(200).optional(),
  tag: z.string().trim().max(50).optional(),
  event: z.coerce.number().int().positive().optional(),
});

export type ContactSearch = z.infer<typeof contactSearchSchema>;
