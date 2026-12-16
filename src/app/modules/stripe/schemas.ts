import { z } from "zod";
import { MIN_CARD_AMOUNT_JPY } from "./constants";

const jpyAmountSchema = z.int().min(MIN_CARD_AMOUNT_JPY);

export const productSchema = z.object({
  name: z.string().trim().min(1),
  amount: z.string().transform(Number).pipe(jpyAmountSchema),
});

export const priceSchema = z
  .object({
    id: z.string().min(1),
    currency: z.literal("jpy"),
    unit_amount: jpyAmountSchema,
    active: z.literal(true),
    type: z.literal("one_time"),
  })
  .transform(({ id, unit_amount }) => ({ id, amount: unit_amount }));

export type JpyPrice = z.infer<typeof priceSchema>;
