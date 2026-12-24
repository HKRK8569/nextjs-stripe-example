import type { InferResponseType } from "hono/client";
import { ImageOff } from "lucide-react";
import Image from "next/image";
import {
  Pagination,
  PaginationContent,
  PaginationItem,
  PaginationNext,
  PaginationPrevious,
} from "@/components/ui/pagination";
import type { api } from "@/lib/api-client";
import { PaymentModalButton } from "./PaymentModalButton";

type ProductListProps = {
  page: InferResponseType<typeof api.products.$get, 200>;
};

const priceErrors = {
  missing: "価格未設定",
  currency: "日本円非対応",
  unavailable: "決済対象外",
};

export default function ProductList({
  page: { items, previous, next, viewer },
}: ProductListProps) {
  return (
    <section className="space-y-4" aria-label="商品一覧">
      <h1 className="text-2xl font-bold">商品一覧</h1>
      {items.length > 0 && viewer !== "buyer" && (
        <p className="text-sm text-muted-foreground">
          {viewer === "guest"
            ? "購入するには、右上のボタンからログインしてください。"
            : "Stripeの顧客情報が未登録のため、購入できません。"}
        </p>
      )}
      {items.length === 0 ? (
        <p className="rounded-xl border py-12 text-center text-muted-foreground">
          商品はありません
        </p>
      ) : (
        <ul className="grid grid-cols-1 gap-3 min-[360px]:grid-cols-2 sm:gap-5 md:grid-cols-3 lg:grid-cols-4">
          {items.map(({ product, price, thumbnailUrl, isOwn, purchaseStatus }) => (
            <li
              key={product.id}
              className="flex min-w-0 flex-col rounded-xl border bg-background shadow-xs"
            >
              {thumbnailUrl ? (
                <Image
                  unoptimized
                  src={thumbnailUrl}
                  alt=""
                  width={480}
                  height={360}
                  referrerPolicy="no-referrer"
                  className="aspect-4/3 h-auto w-full rounded-t-xl bg-muted object-cover"
                />
              ) : (
                <span className="flex aspect-4/3 w-full flex-col items-center justify-center gap-2 rounded-t-xl bg-muted text-xs text-muted-foreground">
                  <ImageOff aria-hidden className="size-6" />
                  画像なし
                </span>
              )}
              <div className="flex-1 space-y-1.5 p-3 sm:p-4">
                <h2 className="line-clamp-2 text-sm font-semibold wrap-anywhere sm:text-base">
                  {product.name}
                </h2>
                {product.description && (
                  <p className="line-clamp-3 text-xs leading-relaxed wrap-anywhere text-muted-foreground sm:text-sm">
                    {product.description}
                  </p>
                )}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 px-3 pb-3 sm:px-4 sm:pb-4">
                <p className="text-sm font-semibold tabular-nums sm:text-base">
                  {"error" in price
                    ? priceErrors[price.error]
                    : `${price.amount.toLocaleString("ja-JP")}円`}
                </p>
                {isOwn ? (
                  <span className="rounded-full bg-muted px-2 py-1 text-xs font-medium text-muted-foreground">
                    自分の出品
                  </span>
                ) : viewer === "buyer" ? (
                  <PaymentModalButton
                    key={purchaseStatus ?? "available"}
                    productId={product.id}
                    priceId={"id" in price ? price.id : ""}
                    amount={"amount" in price ? price.amount : 0}
                    initialStatus={purchaseStatus}
                  />
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}
      {(previous || next) && (
        <Pagination aria-label="商品一覧のページ移動">
          <PaginationContent>
            <PaginationItem>
              <PaginationPrevious
                href={
                  previous
                    ? `?before=${encodeURIComponent(previous)}`
                    : undefined
                }
              />
            </PaginationItem>
            <PaginationItem>
              <PaginationNext
                href={next ? `?after=${encodeURIComponent(next)}` : undefined}
              />
            </PaginationItem>
          </PaginationContent>
        </Pagination>
      )}
    </section>
  );
}
