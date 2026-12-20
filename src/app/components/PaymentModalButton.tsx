"use client";

// https://docs.stripe.com/payments/quickstart
import { type FormEvent, useEffect, useState, type RefObject } from "react";
import { usePaymentModal } from "../hooks/usePaymentModal";
import type { InferResponseType } from "hono/client";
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

const PaymentModalHeaderComponent = ({ onClose }: PaymentModalHeaderProps) => {
  return (
    <div className="w-full flex justify-end pb-2">
      <Button
        variant="ghost"
        size="icon"
        type="button"
        onClick={onClose}
        aria-label="閉じる"
      >
        <X />
      </Button>
    </div>
  );
};

type CheckoutFormProps = {
  onClosePaymentModal: () => void;
};
const CheckoutForm = ({ onClosePaymentModal }: CheckoutFormProps) => {
  const stripe = useStripe();
  const elements = useElements();
  const [isProcessing, setIsProcessing] = useState(false);
  const [isComplete, setIsComplete] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();

    if (!stripe || !elements || isProcessing) {
      return;
    }
    setIsProcessing(true);

    const { error, paymentIntent } = await stripe.confirmPayment({
      elements,
      confirmParams: {
        return_url: window.location.origin,
      },
      // カード決済はリダイレクトせずその場で結果を受け取る
      redirect: "if_required",
    });

    // TODO: コンビニ払いなどリダイレクト型の決済手段を有効化する際は、
    // return_url先のページで payment_intent_client_secret を読んで結果を表示する
    // TODO: succeeded以外のステータス（processingなど）やエラー種別ごとの分岐を実装する
    if (error) {
      alert(error.message ?? "決済に失敗しました。");
      setIsProcessing(false);
    } else if (paymentIntent?.status === "succeeded") {
      alert("決済に成功しました。");
      onClosePaymentModal();
    }
  };

  return (
    <form id="payment-form" onSubmit={handleSubmit}>
      <PaymentElement
        id="payment-element"
        options={paymentElementOptions}
        onChange={(event) => setIsComplete(event.complete)}
      />
      <Button
        className="mt-4 w-full"
        size="lg"
        type="submit"
        disabled={!stripe || isProcessing || !isComplete}
      >
        {isProcessing ? "処理中..." : "今すぐ支払う"}
      </Button>
    </form>
  );
};

type PaymentSession = InferResponseType<
  (typeof api)["payment-intents"]["$post"],
  201
>;

type PaymentModalProps = {
  priceId: string;
  modalRef: RefObject<HTMLDivElement | null>;
  onClosePaymentModal: () => void;
};
const PaymentModal = ({
  priceId,
  modalRef,
  onClosePaymentModal,
}: PaymentModalProps) => {
  const [payment, setPayment] = useState<PaymentSession | null>();

  useEffect(() => {
    const controller = new AbortController();
    async function startPayment() {
      try {
        const response = await api["payment-intents"].$post(
          { json: { priceId } },
          { init: { signal: controller.signal } }
        );
        setPayment(response.ok ? await response.json() : null);
      } catch {
        if (!controller.signal.aborted) setPayment(null);
      }
    }
    startPayment();
    return () => controller.abort();
  }, [priceId]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 text-left whitespace-normal">
      <div
        ref={modalRef}
        className="max-h-full w-full max-w-[700px] overflow-y-auto rounded-lg bg-background p-4 shadow-lg"
      >
        <PaymentModalHeaderComponent onClose={onClosePaymentModal} />
        {payment === null ? (
          <p role="alert">決済を開始できませんでした。もう一度お試しください。</p>
        ) : payment ? (
          <Elements options={{ ...payment, appearance }} stripe={stripePromise}>
            <CheckoutForm onClosePaymentModal={onClosePaymentModal} />
          </Elements>
        ) : (
          <Loader />
        )}
      </div>
    </div>
  );
};

type PaymentModalButtonProps = {
  priceId: string;
};
export const PaymentModalButton = ({ priceId }: PaymentModalButtonProps) => {
  const {
    isOpenPaymentModal,
    modalRef,
    onOpenPaymentModal,
    onClosePaymentModal,
  } = usePaymentModal();

  return (
    <>
      <Button
        onClick={onOpenPaymentModal}
        type="button"
        size="sm"
        disabled={!priceId}
      >
        購入
      </Button>
      {isOpenPaymentModal && (
        <PaymentModal
          priceId={priceId}
          modalRef={modalRef}
          onClosePaymentModal={onClosePaymentModal}
        />
      )}
    </>
  );
};
