import { CircleCheck, CircleAlert, Clock3, ArrowLeft } from "lucide-react";
import { redirect } from "next/navigation";
import { serverApi } from "@/app/api/server-client";
import { Button } from "@/components/ui/button";
import { isPaymentIntentId } from "@/lib/stripe";

export const metadata = {
  title: "お支払い結果",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
} as const;

function paymentMessage(status: string) {
  switch (status) {
    case "succeeded":
      return {
        title: "お支払いが完了しました",
        detail:
          "ご購入ありがとうございます。商品一覧への反映に少し時間がかかる場合があります。",
      };
    case "processing":
      return {
        title: "お支払いを処理しています",
        detail: "再度支払わず、しばらくしてから結果をご確認ください。",
        retry: true,
      };
    case "requires_action":
      return {
        title: "追加認証が必要です",
        detail: "決済サービスの案内に従って認証を完了してください。",
        retry: true,
      };
    case "requires_payment_method":
      return {
        title: "お支払いに失敗しました",
        detail: "商品一覧に戻り、支払い方法を確認してもう一度お試しください。",
      };
    case "canceled":
      return {
        title: "お支払いがキャンセルされました",
        detail: "商品一覧からもう一度お試しいただけます。",
      };
    case "requires_capture":
    case "requires_confirmation":
      return {
        title: "お支払いの確定待ちです",
        detail: "再度支払わず、しばらくしてから結果をご確認ください。",
        retry: true,
      };
    default:
      return {
        title: "お支払い結果を確認できません",
        detail: "商品一覧で購入状態をご確認ください。",
        retry: true,
      };
  }
}

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function PurchaseComplete({ searchParams }: Props) {
  const query = await searchParams;
  const id = query.payment_intent;
  const validId = isPaymentIntentId(id);
  const path = "/purchase/complete";
  const resultUrl = validId ? `${path}?payment_intent=${id}` : path;

  // Stripeが付与したclient_secretを以降のURLやログイン後の戻り先に残さない。
  if (
    query.payment_intent_client_secret !== undefined ||
    query.redirect_status !== undefined
  ) {
    redirect(resultUrl);
  }

  const response = validId
    ? await serverApi["payment-intents"].result
        .$post({ json: { paymentIntentId: id } })
        .catch(() => null)
    : null;
  // 認証ミドルウェアが返す401はHonoのルートの推論型に含まれない。
  const httpStatus: number | undefined = response?.status;
  const loginRequired = httpStatus === 401;
  const payment = response?.ok ? await response.json() : null;

  const message = paymentMessage(payment?.status ?? "unknown");
  const success = payment?.status === "succeeded";
  const Icon = success
    ? CircleCheck
    : message.retry && payment
      ? Clock3
      : CircleAlert;
  return (
    <main className="mx-auto max-w-md py-8">
      <section className="rounded-2xl border bg-background p-6 text-center shadow-xs sm:p-8">
        <Icon
          aria-hidden
          className={`mx-auto mb-5 size-12 ${success ? "text-primary" : "text-muted-foreground"}`}
        />
        <h1 className="text-xl font-bold sm:text-2xl">{message.title}</h1>
        <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
          {loginRequired
            ? "購入時のアカウントでログインしてください。"
            : message.detail}
        </p>
        {payment && (
          <dl className="mt-6 space-y-3 border-y py-5 text-sm">
            <div className="flex justify-between gap-4">
              <dt className="shrink-0 text-muted-foreground">商品名</dt>
              <dd className="text-right font-medium wrap-anywhere">
                {payment.productName}
              </dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-muted-foreground">金額</dt>
              <dd className="text-lg font-semibold tabular-nums">
                {payment.amount.toLocaleString("ja-JP")}円
              </dd>
            </div>
          </dl>
        )}
        <div className="mt-6 grid gap-3">
          {message.retry && validId && !loginRequired && (
            <Button asChild variant="outline">
              <a href={resultUrl}>支払い結果を再確認</a>
            </Button>
          )}
          <Button asChild>
            <a href="/">
              <ArrowLeft aria-hidden />
              商品一覧に戻る
            </a>
          </Button>
        </div>
      </section>
    </main>
  );
}
