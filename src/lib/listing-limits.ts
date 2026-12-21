import { MIN_CARD_AMOUNT_JPY } from "@/server/modules/stripe/constants";

export const listingLimits = {
  title: 250,
  description: 5000,
  minPrice: MIN_CARD_AMOUNT_JPY,
  maxPrice: 99_999_999,
  fileSize: 4 * 1024 * 1024,
  imageTypes: ["image/jpeg", "image/png", "image/webp"],
};
