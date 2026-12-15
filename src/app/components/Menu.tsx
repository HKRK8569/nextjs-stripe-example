import Link from "next/link";
import { Button } from "@/components/ui/button";

type Props = {
  active: "buy" | "list";
};

export default function Menu({ active }: Props) {
  return (
    <nav
      aria-label="メインメニュー"
      className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1"
    >
      <Button asChild variant={active === "buy" ? "outline" : "ghost"}>
        <Link href="/" aria-current={active === "buy" ? "page" : undefined}>
          購入
        </Link>
      </Button>
      <Button asChild variant={active === "list" ? "outline" : "ghost"}>
        <Link
          href="/list"
          aria-current={active === "list" ? "page" : undefined}
        >
          商品管理
        </Link>
      </Button>
    </nav>
  );
}
