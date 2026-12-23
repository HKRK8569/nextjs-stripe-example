export const MIN_CARD_AMOUNT_JPY = 50;

export function isPaymentIntentId(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^pi_[a-zA-Z0-9_]{1,200}$/.test(value) &&
    !value.includes("_secret_")
  );
}
