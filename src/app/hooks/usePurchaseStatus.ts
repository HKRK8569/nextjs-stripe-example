import type { InferResponseType } from "hono/client";
import { useEffect, useState } from "react";
import { api } from "@/lib/api-client";

const checkStatus = api["payment-intents"].status.$post;
export type PurchaseStatus = InferResponseType<
  typeof checkStatus,
  200
>["status"];

// 画面の自動確認だけを止める。購入中のロックはサーバーで管理する。
export function watchPurchase(
  productId: string,
  failedIntentId: string | undefined,
  onResult: (status: PurchaseStatus) => void,
  onPause: () => void
) {
  const controller = new AbortController();
  const { signal } = controller;
  let timer: ReturnType<typeof setTimeout>;
  let delay = 1000;
  const timeout = setTimeout(pause, 60_000);

  function stop() {
    controller.abort();
    clearTimeout(timer);
    clearTimeout(timeout);
  }

  function pause() {
    stop();
    onPause();
  }

  async function check() {
    try {
      const response = await checkStatus(
        { json: { productId, failedIntentId } },
        { init: { signal } }
      );
      if (signal.aborted) return;
      if (response.ok) {
        const result = await response.json();
        if (signal.aborted) return;
        if (result.status !== "pending") {
          stop();
          onResult(result.status);
          return;
        }
      } else if (response.status < 500) {
        pause();
        return;
      }
    } catch {
      // 通信障害でも、状態を確認できるまでは再購入を許可しない。
    }
    if (!signal.aborted) {
      timer = setTimeout(check, delay);
      delay = Math.min(delay * 2, 15_000);
    }
  }

  check();
  return stop;
}

export function usePurchaseStatus(productId: string, initial: PurchaseStatus) {
  const [status, setStatus] = useState(initial);
  const [failedIntentId, setFailedIntentId] = useState<string>();
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (status !== "pending" || paused) return;
    return watchPurchase(productId, failedIntentId, setStatus, () =>
      setPaused(true)
    );
  }, [status, productId, failedIntentId, paused]);

  function recheck(failedId?: string) {
    setFailedIntentId(failedId);
    setStatus("pending");
    setPaused(false);
  }

  return { status, recheck, paused, refresh: () => setPaused(false) };
}
