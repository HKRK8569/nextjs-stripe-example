"use client";

// https://docs.stripe.com/payments/quickstart
import {
  type FormEvent,
  useEffect,
  useRef,
  useState,
  type RefObject,
} from "react";
import { usePaymentModal } from "../hooks/usePaymentModal";
import {
  usePurchaseStatus,
  type PurchaseStatus,
} from "../hooks/usePurchaseStatus";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Elements,
  PaymentElement,
  useElements,
  useStripe,
} from "@stripe/react-stripe-js";
import {
  type Appearance,
  loadStripe,
  type StripePaymentElementOptions,
} from "@stripe/stripe-js";
import { api } from "@/lib/api-client";
import { Loader } from "./Loader";

type PaymentModalHeaderProps = {
  onClose: () => void;
  disabled: boolean;
};

const appearance: Appearance = {
  theme: "stripe",
  variables: {
    colorPrimary: "#4ade80",
    colorBackground: "#ffffff",
    colorText: "#111111",
  },
};

const paymentElementOptions: StripePaymentElementOptions = {
  layout: "tabs",
};

const stripePromise = loadStripe(
  process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY || ""
);

const PaymentModalHeaderComponent = ({
  onClose,
  disabled,
}: PaymentModalHeaderProps) => {
  return (
    <div className="w-full flex justify-end pb-2">
      <Button
        variant="ghost"
        size="icon"
        type="button"
        onClick={onClose}
        disabled={disabled}
        aria-label="閉じる"
      >
        <X />
      </Button>
    </div>
  );
};

const payments = api["payment-intents"];
type CheckoutFormProps = {
  priceId: string;
  isProcessing: boolean;
  setProcessing: (value: boolean) => void;
  recheck: (failedIntentId?: string) => void;
  status: PurchaseStatus;
  paused: boolean;
  refresh: () => void;
};

function CheckoutForm({
  priceId,
  isProcessing,
  setProcessing,
  recheck,
  status,
  paused,
  refresh,
}: CheckoutFormProps) {
  const stripe = useStripe();
  const elements = useElements();
  const [isComplete, setIsComplete] = useState(false);

  const [message, setMessage] = useState("");
  const attempt = useRef<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!stripe || !elements || isProcessing || status) return;

    setProcessing(true);
    setMessage("");
    let intentId: string | undefined;
    try {
      const validation = await elements.submit();
      if (validation.error) {
        setMessage(validation.error.message ?? "入力内容を確認してください。");
        return;
      }

      // APIの通信が途切れたら、同じ試行IDで再送する。
      attempt.current ??= crypto.randomUUID();
      const response = await payments.$post({
        json: { priceId, attemptId: attempt.current },
      });
      if (response.status !== 201) {
        const result = await response.json();
        setMessage(result.error ?? "決済を開始できませんでした。");
        if (response.status === 409) recheck();
        return;
      }

      const { clientSecret, paymentIntentId } = await response.json();
      intentId = paymentIntentId;
      attempt.current = null;
      // 成功時はStripeが完了画面へ遷移する。即時エラーはこのフォームに表示する。
      const { error } = await stripe.confirmPayment({
        elements,
        clientSecret,
        confirmParams: {
          return_url: new URL("/purchase/complete", window.location.origin)
            .href,
        },
      });
      const canDisplay =
        error.type === "card_error" || error.type === "validation_error";
      setMessage(
        canDisplay && error.message
          ? error.message
          : "決済を完了できませんでした。購入状態をご確認ください。"
      );
      recheck(intentId);
    } catch {
      if (intentId) {
        setMessage("決済結果を確認できませんでした。購入状態を再確認します。");
        recheck(intentId);
      } else {
        setMessage("決済を開始できませんでした。もう一度お試しください。");
      }
    } finally {
      setProcessing(false);
    }
  };

  return (
    <form onSubmit={handleSubmit}>
      <PaymentElement
        options={paymentElementOptions}
        onChange={(event) => setIsComplete(event.complete)}
      />
      {message && (
        <p
          role="alert"
          className="mt-3 rounded-md bg-red-50 p-3 text-sm text-red-800"
        >
          {message}
        </p>
      )}
      {paused ? (
        <Button
          className="mt-4 w-full"
          size="lg"
          type="button"
          onClick={refresh}
        >
          購入状態を再確認
        </Button>
      ) : (
        <Button
          className="mt-4 w-full"
          size="lg"
          type="submit"
          disabled={!stripe || isProcessing || !isComplete || status !== null}
        >
          {isProcessing
            ? "購入中"
            : status === "pending"
              ? "購入状態を確認中"
              : status === "purchased"
                ? "購入済み"
                : "今すぐ支払う"}
        </Button>
      )}
    </form>
  );
}

type PaymentModalProps = CheckoutFormProps & {
  amount: number;
  modalRef: RefObject<HTMLDivElement | null>;
  onClosePaymentModal: () => void;
};

function PaymentModal({
  amount,
  modalRef,
  onClosePaymentModal,
  ...checkout
}: PaymentModalProps) {
  const [sessionSecret, setSessionSecret] = useState<string | null>();

  useEffect(() => {
    const controller = new AbortController();
    async function loadSession() {
      try {
        const response = await payments.session.$post(
          {},
          { init: { signal: controller.signal } }
        );
        if (!response.ok) throw new Error("CustomerSession unavailable");
        setSessionSecret((await response.json()).customerSessionClientSecret);
      } catch {
        if (!controller.signal.aborted) setSessionSecret(null);
      }
    }
    loadSession();
    return () => controller.abort();
  }, []);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 text-left whitespace-normal">
      <div
        ref={modalRef}
        className="max-h-full w-full max-w-[700px] overflow-y-auto rounded-lg bg-background p-4 shadow-lg"
      >
        <PaymentModalHeaderComponent
          onClose={onClosePaymentModal}
          disabled={checkout.isProcessing}
        />
        {sessionSecret === null ? (
          <p role="alert">
            決済を開始できませんでした。もう一度お試しください。
          </p>
        ) : sessionSecret ? (
          <Elements
            options={{
              mode: "payment",
              currency: "jpy",
              locale: "ja",
              amount,
              customerSessionClientSecret: sessionSecret,
              appearance,
            }}
            stripe={stripePromise}
          >
            <CheckoutForm {...checkout} />
          </Elements>
        ) : (
          <Loader />
        )}
      </div>
    </div>
  );
}

type PaymentModalButtonProps = {
  productId: string;
  priceId: string;
  amount: number;
  initialStatus: PurchaseStatus;
};

export function PaymentModalButton({
  productId,
  priceId,
  amount,
  initialStatus,
}: PaymentModalButtonProps) {
  const { status, recheck, paused, refresh } = usePurchaseStatus(
    productId,
    initialStatus
  );
  const [isProcessing, setProcessing] = useState(false);
  const {
    isOpenPaymentModal,
    modalRef,
    onOpenPaymentModal,
    onClosePaymentModal,
  } = usePaymentModal(isProcessing);

  return (
    <>
      <Button
        onClick={onOpenPaymentModal}
        type="button"
        size="sm"
        aria-live="polite"
        disabled={!priceId || isProcessing || status !== null}
      >
        {status === "purchased"
          ? "購入済み"
          : isProcessing || status === "pending"
            ? "購入中"
            : "購入"}
      </Button>
      {paused && !isOpenPaymentModal && (
        <Button type="button" size="sm" variant="outline" onClick={refresh}>
          再確認
        </Button>
      )}
      {isOpenPaymentModal && (
        <PaymentModal
          priceId={priceId}
          amount={amount}
          modalRef={modalRef}
          onClosePaymentModal={onClosePaymentModal}
          isProcessing={isProcessing}
          setProcessing={setProcessing}
          status={status}
          paused={paused}
          refresh={refresh}
          recheck={recheck}
        />
      )}
    </>
  );
}
