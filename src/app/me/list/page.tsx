"use client";

import type { InferResponseType } from "hono/client";
import { ArrowLeft, PackageOpen, Plus } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api-client";
import { authClient } from "@/lib/auth-client";
import { ListingDialog, type ListingAction } from "./ListingDialog";
import { ListingRow } from "./ListingRow";

type Listings = InferResponseType<typeof api.me.list.$get, 200>;
export type Listing = Listings["items"][number];

export default function ListingPage() {
  const { data: session, isPending, error } = authClient.useSession();
  return (
    <main className="mx-auto max-w-2xl space-y-6">
      <title>商品管理</title>
      <Link
        href="/"
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-primary"
      >
        <ArrowLeft className="size-4" aria-hidden />
        商品一覧に戻る
      </Link>
      {session ? (
        <ListingManager key={session.user.id} />
      ) : (
        <>
          <h1 className="text-2xl font-bold">商品管理</h1>
          <p role="status" className="text-sm text-muted-foreground">
            {isPending
              ? "ログイン状態を確認中…"
              : error
                ? "ログイン状態を確認できませんでした。"
                : "商品を管理するには、右上のボタンからログインしてください。"}
          </p>
        </>
      )}
    </main>
  );
}

function ListingManager() {
  const [list, setList] = useState<Listings>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [action, setAction] = useState<ListingAction>();

  const load = useCallback(async (before?: number, signal?: AbortSignal) => {
    setLoading(true);
    setError("");
    try {
      const response = await api.me.list.$get(
        { query: { before: before?.toString() } },
        { init: { signal } }
      );
      const page = await response.json();
      if (signal?.aborted) return;
      if ("error" in page) {
        setError(page.error);
      } else {
        setList((prev) => ({
          items: [...(prev?.items ?? []), ...page.items],
          next: page.next,
        }));
      }
    } catch {
      if (!signal?.aborted) setError("商品を取得できませんでした。");
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    load(undefined, controller.signal);
    return () => controller.abort();
  }, [load]);

  function applyChange(item: Listing | null) {
    if (!list || !action) return;
    let items = list.items;
    if (action.type === "create") {
      if (item) items = [item, ...items];
    } else if (item) {
      items = items.map((row) => (row.id === item.id ? item : row));
    } else {
      items = items.filter((row) => row.id !== action.item.id);
    }
    setList({ ...list, items });
    setAction(undefined);
  }

  return (
    <>
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">商品管理</h1>
        <Button
          onClick={() => setAction({ type: "create" })}
          disabled={!list || loading}
        >
          <Plus aria-hidden />
          出品する
        </Button>
      </div>
      {list &&
        (list.items.length ? (
          <ul
            className="divide-y rounded-xl border shadow-xs"
            aria-label="自分の出品商品"
          >
            {list.items.map((item) => (
              <ListingRow
                key={item.id}
                item={item}
                disabled={loading}
                onAction={setAction}
              />
            ))}
          </ul>
        ) : (
          !list.next && (
            <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed px-4 py-14 text-center">
              <div className="mb-2 rounded-full bg-green-50 p-4 text-primary">
                <PackageOpen className="size-7" aria-hidden />
              </div>
              <h2 className="font-semibold">出品した商品はまだありません</h2>
              <p className="text-sm text-muted-foreground">
                「出品する」から最初の商品を登録しましょう。
              </p>
            </div>
          )
        ))}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {loading ? (
        <p role="status" className="text-center text-sm text-muted-foreground">
          商品を読み込み中…
        </p>
      ) : (
        (error || list?.next) && (
          <Button
            className="mx-auto flex"
            variant="outline"
            onClick={() => load(list?.next ?? undefined)}
          >
            {error ? "再試行" : "さらに表示"}
          </Button>
        )
      )}
      {action && (
        <ListingDialog
          action={action}
          onClose={() => setAction(undefined)}
          onSuccess={applyChange}
        />
      )}
    </>
  );
}
