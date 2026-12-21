import { ImagePlus, X } from "lucide-react";
import Image from "next/image";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api-client";
import { listingLimits } from "@/lib/listing-limits";
import type { Listing } from "./page";

export type ListingAction =
  { type: "create" } | { type: "pause" | "resume" | "delete"; item: Listing };

type Props = {
  action: ListingAction;
  onClose: () => void;
  onSuccess: (item: Listing | null) => void;
};

const actions = {
  create: { title: "商品を出品", submit: "出品する" },
  pause: {
    status: "paused",
    title: "出品を停止しますか？",
    submit: "出品を停止する",
    description: "商品一覧に表示されなくなります。あとから出品を再開できます。",
  },
  resume: {
    status: "active",
    title: "出品を再開しますか？",
    submit: "出品を再開する",
    description: "商品一覧に再び表示されます。",
  },
  delete: {
    status: null,
    title: "商品を削除しますか？",
    submit: "削除する",
    description:
      "商品管理から商品と画像を削除します。この操作は取り消せません。",
  },
} as const;

function ListingFields() {
  const [preview, setPreview] = useState("");
  useEffect(() => {
    if (preview) return () => URL.revokeObjectURL(preview);
  }, [preview]);

  return (
    <div className="space-y-4 text-sm font-medium">
      <label className="block">
        サムネイル
        <span className="relative mt-1.5 flex cursor-pointer items-center gap-3 rounded-lg border border-dashed border-input p-3 hover:bg-muted/50 focus-within:ring-2 focus-within:ring-ring">
          {preview ? (
            <Image
              src={preview}
              unoptimized
              alt="選択した画像"
              width={64}
              height={64}
              className="size-16 rounded-md object-cover"
            />
          ) : (
            <span className="grid size-16 shrink-0 place-items-center rounded-md bg-green-50 text-primary">
              <ImagePlus aria-hidden />
            </span>
          )}
          <span>
            <span className="block text-primary">
              {preview ? "画像を変更" : "画像を選択"}
            </span>
            <span className="text-xs font-normal text-muted-foreground">
              JPEG・PNG・WebP（4 MiBまで）
            </span>
          </span>
          <input
            type="file"
            name="thumbnail"
            aria-label="サムネイル"
            className="absolute inset-0 size-full cursor-pointer opacity-0"
            accept={listingLimits.imageTypes.join(",")}
            required
            onChange={(e) => {
              const input = e.currentTarget;
              const file = input.files?.[0];
              let message = "";
              if (file && !listingLimits.imageTypes.includes(file.type)) {
                message = "JPEG・PNG・WebPの画像を選択してください。";
              } else if (file && file.size > listingLimits.fileSize) {
                message = "画像は4 MiB以下にしてください。";
              }
              input.setCustomValidity(message);
              setPreview(file && !message ? URL.createObjectURL(file) : "");
              if (message) input.reportValidity();
            }}
          />
        </span>
      </label>
      <label className="block" htmlFor="listing-title">
        タイトル
        <Input
          id="listing-title"
          className="mt-1.5"
          name="title"
          required
          maxLength={listingLimits.title}
          placeholder="商品名を入力"
        />
      </label>
      <label className="block">
        概要
        <textarea
          name="description"
          className="mt-1.5 block w-full resize-y rounded-md border border-input px-3 py-2 text-base shadow-xs outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm"
          rows={3}
          required
          maxLength={listingLimits.description}
          placeholder="商品の特徴や状態を入力"
        />
      </label>
      <label className="block" htmlFor="listing-price">
        価格（円）
        <Input
          className="mt-1.5"
          id="listing-price"
          name="price"
          type="number"
          inputMode="numeric"
          min={listingLimits.minPrice}
          max={listingLimits.maxPrice}
          placeholder={`${listingLimits.minPrice}円以上`}
          required
        />
      </label>
    </div>
  );
}

export function ListingDialog({ action, onClose, onSuccess }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const { title, submit } = actions[action.type];

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError("");
    setBusy(true);
    try {
      if (action.type === "create") {
        const data = new FormData(event.currentTarget);
        const title = String(data.get("title")).trim();
        const description = String(data.get("description")).trim();
        const price = String(Number(data.get("price")));
        const thumbnail = data.get("thumbnail");
        if (!title || !description || !(thumbnail instanceof File)) {
          setError("タイトル・概要・画像を入力してください。");
          return;
        }
        const response = await api.me.list.$post({
          form: { title, description, price, thumbnail },
        });
        if (!response.ok) {
          setError((await response.json()).error);
          return;
        }
        onSuccess(await response.json());
      } else {
        const param = { id: String(action.item.id) };
        const route = api.me.list[":id"];
        const { status } = actions[action.type];
        const response =
          status === null
            ? await route.$delete({ param })
            : await route.$patch({ param, json: { status } });
        if (!response.ok) {
          setError((await response.json()).error);
          return;
        }
        onSuccess(status === null ? null : { ...action.item, status });
      }
    } catch {
      setError(
        "処理結果を確認できませんでした。一覧を再読み込みしてください。"
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby="listing-dialog-title"
      className="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-md rounded-2xl bg-background p-5 text-foreground shadow-xl backdrop:bg-black/45 sm:p-6"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        <div className="flex items-center justify-between">
          <h2 id="listing-dialog-title" className="text-lg font-semibold">
            {title}
          </h2>
          <Button
            type="button"
            size="icon-sm"
            variant="ghost"
            aria-label="閉じる"
            disabled={busy}
            onClick={onClose}
          >
            <X aria-hidden />
          </Button>
        </div>
        {action.type === "create" ? (
          <fieldset disabled={busy}>
            <ListingFields />
          </fieldset>
        ) : (
          <div className="space-y-2 text-sm">
            <p className="line-clamp-2 font-medium wrap-anywhere">
              {action.item.title}
            </p>
            <p className="text-muted-foreground">
              {actions[action.type].description}
            </p>
          </div>
        )}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={onClose}
          >
            キャンセル
          </Button>
          <Button
            type="submit"
            variant={action.type === "delete" ? "destructive" : "default"}
            disabled={busy}
          >
            {busy ? "処理中…" : submit}
          </Button>
        </div>
      </form>
    </dialog>
  );
}
