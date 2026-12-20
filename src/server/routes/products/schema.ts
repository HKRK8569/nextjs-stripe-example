import { z } from "zod";

const cursor = z.union([z.string(), z.array(z.string())]).optional();

export const productQuery = z.object({ after: cursor, before: cursor });
export type ProductQuery = z.infer<typeof productQuery>;
