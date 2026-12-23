import { z } from "zod";
import { isPaymentIntentId } from "@/lib/stripe";

export const paymentBody = z.strictObject({
  attemptId: z.uuid().optional(),
  priceId: z
    .string()
    .regex(/^price_[a-zA-Z0-9_]+$/)
    .max(255),
});

export const statusBody = z.strictObject({
  productId: z.string().min(1).max(255),
  failedIntentId: z.string().startsWith("pi_").max(255).optional(),
});

export const resultBody = z.strictObject({
  paymentIntentId: z.string().refine(isPaymentIntentId),
});
