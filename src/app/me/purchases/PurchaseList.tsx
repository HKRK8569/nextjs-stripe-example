import type { InferResponseType } from "hono/client";
import { CalendarDays, ImageOff, ShoppingBag } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import type { api } from "@/lib/api-client";

export type Purchases = InferResponseType<typeof api.me.purchases.$get, 200>;

const purchaseDate = new Intl.DateTimeFormat("ja-JP", {
  dateStyle: "long",
  timeZone: "Asia/Tokyo",
});

export function PurchaseList({ items }: Pick<Purchases, "items">) {
  if (!items.length) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed px-4 py-14 text-center">
        <div className="rounded-full bg-green-50 p-4 text-primary">
          <ShoppingBag className="size-7" aria-hidden />
        </div>
        <h2 className="font-semibold">購入した商品はまだありません</h2>
        <Button asChild className="mt-2">
          <Link href="/">商品を探す</Link>
        </Button>
      </div>
    );
  }

  return (
    <ul
      aria-label="購入済みの商品"
      className="divide-y rounded-xl border shadow-xs"
    >
      {items.map((item) => (
        <li
          key={item.id}
          className="flex items-start gap-3 p-3 sm:items-center sm:gap-5 sm:p-5"
        >
          {item.thumbnailUrl ? (
            <Image
              unoptimized
              src={item.thumbnailUrl}
              alt=""
              width={128}
              height={96}
              referrerPolicy="no-referrer"
              className="size-20 shrink-0 rounded-lg bg-muted object-cover sm:h-24 sm:w-32"
            />
          ) : (
            <span className="flex size-20 shrink-0 flex-col items-center justify-center gap-1 rounded-lg bg-muted text-xs text-muted-foreground sm:h-24 sm:w-32">
              <ImageOff className="size-5" aria-hidden />
              画像なし
            </span>
          )}
          <div className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:items-center sm:gap-5">
            <div className="min-w-0 flex-1">
              <h2 className="text-sm font-semibold wrap-anywhere sm:text-base">
                {item.title ?? "商品情報を取得できません"}
              </h2>
              {item.description && (
                <p className="mt-1 line-clamp-2 text-xs wrap-anywhere text-muted-foreground sm:text-sm">
                  {item.description}
                </p>
              )}
              <p className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground">
                <CalendarDays className="size-3.5" aria-hidden />
                <time dateTime={item.purchasedAt}>
                  {purchaseDate.format(new Date(item.purchasedAt))} 購入
                </time>
              </p>
            </div>
            <p className="shrink-0 text-sm font-semibold tabular-nums sm:text-base">
              <span className="sr-only">購入金額 </span>¥
              {item.amount.toLocaleString("ja-JP")}
            </p>
          </div>
        </li>
      ))}
    </ul>
  );
}
