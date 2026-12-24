import { z } from "zod";

export const purchaseQuery = z.strictObject({
  before: z
    .string()
    .regex(/^[1-9]\d*$/)
    .transform(Number)
    .pipe(z.int32())
    .optional(),
});
