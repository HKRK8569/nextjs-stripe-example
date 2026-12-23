import { z } from "zod";
import { MIN_CARD_AMOUNT_JPY } from "@/lib/stripe";

const jpyAmountSchema = z.int().min(MIN_CARD_AMOUNT_JPY);

const priceSchema = z
  .object({
    id: z.string().min(1),
    currency: z.literal("jpy"),
    unit_amount: jpyAmountSchema,
    active: z.literal(true),
    type: z.literal("one_time"),
  })
  .transform(({ id, unit_amount }) => ({ id, amount: unit_amount }));

type JpyPrice = z.infer<typeof priceSchema>;

export function getJpyPrice(
  price: unknown
): JpyPrice | { error: "missing" | "currency" | "unavailable" } {
  if (!price || typeof price === "string") return { error: "missing" };
  const result = priceSchema.safeParse(price);
  if (result.success) return result.data;

  const invalidCurrency = result.error.issues.some(
    (issue) => issue.path[0] === "currency"
  );
  return { error: invalidCurrency ? "currency" : "unavailable" };
}
