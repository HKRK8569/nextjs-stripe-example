import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { Ellipsis, Pause, Play, Trash2 } from "lucide-react";
import Image from "next/image";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { ListingAction } from "./ListingDialog";
import type { Listing } from "./page";

type Props = {
  item: Listing;
  disabled: boolean;
  onAction: (action: ListingAction) => void;
};

export function ListingRow({ item, disabled, onAction }: Props) {
  const active = item.status === "active";
  const StatusIcon = active ? Pause : Play;
  return (
    <li className="flex items-center gap-3 p-3 sm:gap-4 sm:p-4">
      <Image
        unoptimized
        src={item.thumbnailUrl}
        alt=""
        width={80}
        height={80}
        className="size-16 rounded-lg bg-muted object-cover sm:size-20"
      />
      <div className="min-w-0 flex-1 space-y-1">
        <h2 className="line-clamp-2 text-sm font-semibold wrap-anywhere sm:text-base">
          {item.title}
        </h2>
        {item.description && (
          <p className="truncate text-xs text-muted-foreground sm:text-sm">
            {item.description}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="text-sm font-semibold tabular-nums">
            {item.price === null
              ? "価格未設定"
              : `¥${item.price.toLocaleString("ja-JP")}`}
          </span>
          <span
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium",
              active
                ? "bg-green-50 text-green-800"
                : "bg-muted text-muted-foreground"
            )}
          >
            <span className="size-1.5 rounded-full bg-current" />
            {active ? "出品中" : "停止中"}
          </span>
        </div>
      </div>
      <DropdownMenu.Root>
        <DropdownMenu.Trigger asChild>
          <Button
            variant="ghost"
            size="icon"
            disabled={disabled}
            aria-label={`${item.title}の操作`}
          >
            <Ellipsis className="size-5" aria-hidden />
          </Button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content
            align="end"
            sideOffset={4}
            collisionPadding={12}
            className="z-50 w-36 rounded-lg border bg-background p-1 text-sm shadow-md"
          >
            <DropdownMenu.Item
              className="flex cursor-pointer items-center gap-2 rounded-md p-2 outline-none data-[highlighted]:bg-accent"
              onSelect={() =>
                onAction({ type: active ? "pause" : "resume", item })
              }
            >
              <StatusIcon className="size-4" aria-hidden />
              {active ? "出品停止" : "出品再開"}
            </DropdownMenu.Item>
            <DropdownMenu.Item
              className="flex cursor-pointer items-center gap-2 rounded-md p-2 text-destructive outline-none data-[highlighted]:bg-red-50"
              onSelect={() => onAction({ type: "delete", item })}
            >
              <Trash2 className="size-4" aria-hidden />
              削除
            </DropdownMenu.Item>
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
    </li>
  );
}
