import { z } from "zod";
import { listingLimits } from "@/lib/listing-limits";

export const listingForm = z.strictObject({
  title: z.string().trim().min(1).max(listingLimits.title),
  description: z.string().trim().min(1).max(listingLimits.description),
  price: z
    .string()
    .regex(/^\d+$/)
    .transform(Number)
    .pipe(z.int().min(listingLimits.minPrice).max(listingLimits.maxPrice)),
  thumbnail: z.file().min(1).mime(listingLimits.imageTypes),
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
