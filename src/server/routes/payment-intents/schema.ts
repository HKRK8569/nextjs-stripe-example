import { z } from "zod";

export const paymentBody = z.strictObject({
  priceId: z
    .string()
    .regex(/^price_[a-zA-Z0-9_]+$/)
    .max(255),
});
