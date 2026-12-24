"use client";

import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { LogIn, LogOut, Package, ShoppingBag } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth-client";

export function AccountMenu({ googleEnabled }: { googleEnabled: boolean }) {
  const { data: session, isPending, error } = authClient.useSession();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function handleAuth() {
    if (!session && !googleEnabled) {
      setMessage("Google ログインは未設定です。");
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      if (session) {
        const result = await authClient.signOut();
        if (result.error) throw result.error;
        window.location.reload();
      } else {
        const result = await authClient.signIn.social({
          provider: "google",
          callbackURL: window.location.pathname + window.location.search,
        });
        if (result.error) throw result.error;
      }
    } catch {
      setBusy(false);
      setMessage(
        session ? "ログアウトに失敗しました。" : "ログインに失敗しました。",
      );
    }
  }

  if (isPending) {
    return (
      <span
        role="status"
        className="size-9 rounded-full bg-muted motion-safe:animate-pulse"
      >
        <span className="sr-only">ログイン状態を確認中</span>
      </span>
    );
  }
  if (error) {
    return <p role="alert">ログイン状態を確認できませんでした。</p>;
  }

  const user = session?.user;
  return (
    <>
      {message && (
        <p role="alert" className="text-sm text-destructive">
          {message}
        </p>
      )}
      {user ? (
        <DropdownMenu.Root>
          <DropdownMenu.Trigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="rounded-full ring-1 ring-border hover:ring-primary"
              aria-label="アカウントメニュー"
              disabled={busy}
            >
              <Avatar>
                <AvatarImage
                  src={user.image || undefined}
                  alt=""
                  referrerPolicy="no-referrer"
                />
                <AvatarFallback className="bg-green-100 font-semibold text-green-800">
                  {Array.from(user.name.trim() || user.email)[0]?.toUpperCase()}
                </AvatarFallback>
              </Avatar>
            </Button>
          </DropdownMenu.Trigger>
          <DropdownMenu.Portal>
            <DropdownMenu.Content
              align="end"
              sideOffset={8}
              collisionPadding={12}
              className="z-50 w-60 rounded-lg border bg-background p-1 text-sm shadow-md"
            >
              <DropdownMenu.Label className="px-2 py-1.5">
                <p className="truncate font-medium">{user.name}</p>
                <p className="truncate text-xs text-muted-foreground">
                  {user.email}
                </p>
              </DropdownMenu.Label>
              <DropdownMenu.Separator className="my-1 h-px bg-border" />
              <DropdownMenu.Item asChild>
                <Link
                  href="/me/purchases"
                  className="flex items-center gap-2 rounded-md p-2 outline-none data-[highlighted]:bg-accent"
                >
                  <ShoppingBag className="size-4" aria-hidden />
                  所有商品
                </Link>
              </DropdownMenu.Item>
              <DropdownMenu.Item asChild>
                <Link
                  href="/me/list"
                  className="flex items-center gap-2 rounded-md p-2 outline-none data-[highlighted]:bg-accent"
                >
                  <Package className="size-4" aria-hidden />
                  商品管理
                </Link>
              </DropdownMenu.Item>
              <DropdownMenu.Item
                onSelect={handleAuth}
                className="flex cursor-pointer items-center gap-2 rounded-md p-2 outline-none data-[highlighted]:bg-accent"
              >
                <LogOut className="size-4" aria-hidden />
                ログアウト
              </DropdownMenu.Item>
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        </DropdownMenu.Root>
      ) : (
        <Button
          type="button"
          onClick={handleAuth}
          disabled={busy}
          title="Google でログイン"
        >
          <LogIn aria-hidden />
          {busy ? "処理中…" : "ログイン"}
        </Button>
      )}
    </>
  );
}
