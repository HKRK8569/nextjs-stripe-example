import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { createProduct } from "../modules/stripe/actions";
import { MIN_CARD_AMOUNT_JPY } from "../modules/stripe/constants";

export default function ListForm() {
  return (
    <form
      action={createProduct}
      className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
    >
      <label htmlFor="product-name" className="grid gap-2 text-sm font-medium">
        商品名
        <Input
          id="product-name"
          name="name"
          type="text"
          placeholder="商品名を入力"
          pattern=".*\S.*"
          title="空白以外の文字を含む商品名を入力してください"
          required
        />
      </label>
      <label
        htmlFor="product-amount"
        className="grid gap-2 text-sm font-medium"
      >
        価格（円）
        <Input
          id="product-amount"
          name="amount"
          type="number"
          min={MIN_CARD_AMOUNT_JPY}
          step={1}
          placeholder={`${MIN_CARD_AMOUNT_JPY}円以上`}
          required
        />
      </label>
      <Button type="submit">登録</Button>
    </form>
  );
}
