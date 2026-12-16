import { Button } from "@/components/ui/button";
import {
  Pagination,
  PaginationContent,
  PaginationItem,
  PaginationNext,
  PaginationPrevious,
} from "@/components/ui/pagination";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { archiveProduct } from "../modules/stripe/actions";
import type { ProductPage } from "../modules/stripe/types";
import { PaymentModalButton } from "./PaymentModalButton";

type ManagementListProps = {
  page: ProductPage;
  type: "delete" | "buy";
};

const priceErrors = {
  missing: "価格未設定",
  currency: "日本円非対応",
  unavailable: "決済対象外",
};

export default function ManagementList({
  page: { items, previous, next },
  type,
}: ManagementListProps) {
  return (
    <section className="space-y-4" aria-label="商品一覧">
      <div className="rounded-lg border">
        <Table aria-label="商品一覧">
          <TableHeader className="bg-muted/50">
            <TableRow>
              <TableHead className="pl-4">商品名</TableHead>
              <TableHead className="text-right">価格</TableHead>
              <TableHead className="w-24 pr-4 text-right">操作</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.length === 0 && (
              <TableRow>
                <TableCell
                  colSpan={3}
                  className="h-24 text-center text-muted-foreground"
                >
                  商品はありません
                </TableCell>
              </TableRow>
            )}
            {items.map(({ product, price }) => (
              <TableRow key={product.id}>
                <TableCell className="pl-4 font-medium whitespace-normal wrap-anywhere">
                  {product.name}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {"error" in price
                    ? priceErrors[price.error]
                    : `${price.amount.toLocaleString("ja-JP")}円`}
                </TableCell>
                <TableCell className="pr-4 text-right">
                  {type === "delete" ? (
                    <form action={archiveProduct}>
                      <input type="hidden" name="id" value={product.id} />
                      <Button type="submit" size="sm" variant="destructive">
                        削除
                      </Button>
                    </form>
                  ) : (
                    <PaymentModalButton
                      priceId={"id" in price ? price.id : ""}
                    />
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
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
