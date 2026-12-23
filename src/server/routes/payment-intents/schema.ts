import { z } from "zod";

export const paymentBody = z.strictObject({
  attemptId: z.uuid().optional(),
  priceId: z
    .string()
    .regex(/^price_[a-zA-Z0-9_]+$/)
    .max(255),
});
