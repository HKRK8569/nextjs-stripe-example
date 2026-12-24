"use client";

import { ArrowLeft, ChevronDown, LoaderCircle, RotateCw } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api-client";
import { authClient } from "@/lib/auth-client";
import { PurchaseList, type Purchases } from "./PurchaseList";

export default function PurchasesPage() {
  const { data: session, isPending, error } = authClient.useSession();
  return (
    <main className="mx-auto max-w-3xl space-y-6">
      <title>所有商品</title>
      <Link
        href="/"
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-primary"
      >
        <ArrowLeft className="size-4" aria-hidden />
        商品一覧に戻る
      </Link>
      <h1 className="text-2xl font-bold">所有商品</h1>
      {session ? (
        <MyPurchases key={session.user.id} />
      ) : (
        <p role="status" className="text-sm text-muted-foreground">
          {isPending
            ? "ログイン状態を確認中…"
            : error
              ? "ログイン状態を確認できませんでした。"
              : "所有商品を見るには、右上のボタンからログインしてください。"}
        </p>
      )}
    </main>
  );
}

const messages = {
  expired: "ログインの有効期限が切れました。再度ログインしてください。",
  unlinked: "Stripeの顧客情報が未登録です。",
  failed: "所有商品を取得できませんでした。",
};

function MyPurchases() {
  const [list, setList] = useState<Purchases>();
  const [request, setRequest] = useState<{ before?: string } | null>({});
  const [error, setError] = useState<keyof typeof messages>();

  useEffect(() => {
    if (!request) return;
    const controller = new AbortController();
    const { signal } = controller;
    async function load(query: { before?: string }) {
      try {
        const response = await api.me.purchases.$get(
          { query },
          { init: { signal } }
        );
        if (signal.aborted) return;
        if (!response.ok) {
          if (response.status === 401 || response.status === 409) {
            setList(undefined);
            setError(response.status === 401 ? "expired" : "unlinked");
          } else {
            setError("failed");
          }
          return;
        }
        const page = await response.json();
        if (signal.aborted) return;
        setList((current) => ({
          items: [...(current?.items ?? []), ...page.items],
          next: page.next,
        }));
      } catch {
        if (!signal.aborted) setError("failed");
      } finally {
        if (!signal.aborted) setRequest(null);
      }
    }
    load(request);
    return () => controller.abort();
  }, [request]);

  return (
    <>
      {list && <PurchaseList items={list.items} />}
      {error && (
        <p role="alert" className="text-center text-sm text-destructive">
          {messages[error]}
        </p>
      )}
      {request ? (
        <p
          role="status"
          className="flex items-center justify-center gap-2 py-4 text-sm text-muted-foreground"
        >
          <LoaderCircle
            className="size-4 motion-safe:animate-spin"
            aria-hidden
          />
          所有商品を読み込み中…
        </p>
      ) : error === "expired" ? (
        <div className="text-center">
          <Button asChild variant="outline">
            <a href="/me/purchases">ログイン状態を再確認</a>
          </Button>
        </div>
      ) : (
        (error === "failed" || list?.next) && (
          <Button
            className="mx-auto flex"
            variant="outline"
            onClick={() => {
              setError(undefined);
              setRequest({ before: list?.next?.toString() });
            }}
          >
            {error ? <RotateCw aria-hidden /> : <ChevronDown aria-hidden />}
            {error ? "再試行" : "さらに表示"}
          </Button>
        )
      )}
    </>
  );
}
