import { createProduct } from "../modules/stripe/actions";
import { MIN_CARD_AMOUNT_JPY } from "../modules/stripe/constants";

export default function ListForm() {
  return (
    <form
      action={createProduct}
      className="w-full flex items-center justify-between"
    >
      <div className="flex flex-grow gap-2">
        <input
          name="name"
          type="text"
          placeholder="名前"
          pattern=".*\S.*"
          title="空白以外の文字を含む商品名を入力してください"
          required
          className="rounded outline-1 w-1/2 outline-black p-2"
        />
        <input
          name="amount"
          type="number"
          min={MIN_CARD_AMOUNT_JPY}
          step={1}
          placeholder={`価格（${MIN_CARD_AMOUNT_JPY}円以上）`}
          required
          className="rounded outline-1 w-1/2 outline-black p-2"
        />
      </div>
      <button
        type="submit"
        className="ml-4 rounded py-2 px-4 text-white bg-green-400 hover:opacity-50"
      >
        登録
      </button>
    </form>
  );
}
