import { z } from "zod";
import { MIN_CARD_AMOUNT_JPY } from "@/server/modules/stripe/constants";

export const listingForm = z.strictObject({
  title: z.string().trim().min(1).max(250),
  description: z.string().trim().min(1).max(5000),
  price: z
    .string()
    .regex(/^\d+$/)
    .transform(Number)
    .pipe(z.int().min(MIN_CARD_AMOUNT_JPY).max(99_999_999)),
  thumbnail: z.file().min(1).mime(["image/jpeg", "image/png", "image/webp"]),
});

const listingId = z
  .string()
  .regex(/^[1-9]\d*$/)
  .transform(Number)
  .pipe(z.int32());
export const listingParams = z.object({ id: listingId });
export const listingQuery = z.object({ before: listingId.optional() });
export const listingUpdate = z.strictObject({
  status: z.enum(["active", "paused"]),
});

export type NewListing = Omit<z.infer<typeof listingForm>, "thumbnail"> & {
  thumbnail: Buffer;
};
