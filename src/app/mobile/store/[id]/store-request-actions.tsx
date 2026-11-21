"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ShoppingCart } from "lucide-react";
import { BottomSheet, Button, TextAreaField, Toast } from "@/components/field";
import { cancelMaterialRequest, requisitionFromMaterialRequest } from "@/lib/store-actions";

/** The requester's buttons: withdraw while the store hasn't given anything;
 *  raise a purchase request for what the store doesn't have. */
export function StoreRequestActions({ id, code, canWithdraw, shortItems }: { id: string; code: string; canWithdraw: boolean; shortItems: number }) {
  const router = useRouter();
  const [sheet, setSheet] = useState(false);
  const [reason, setReason] = useState("");
  const [toast, setToast] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  const [busy, start] = useTransition();

  if (!canWithdraw && shortItems === 0) return null;
  return (
    <>
      <div className="flex flex-col gap-2">
        {shortItems > 0 ? (
          <>
            <p className="m-0 text-[15px] text-text-2">
              The store doesn&apos;t have {shortItems} of what you asked for. A purchase request can be raised for it, ready for you to check and send.
            </p>
            <Button
              icon={ShoppingCart}
              loading={busy}
              onClick={() =>
                start(async () => {
                  const r = await requisitionFromMaterialRequest(id);
                  if (r.error) setToast({ tone: "error", text: r.error });
                  else if (r.id) router.push(`/mobile/purchases/${r.id}?done=${encodeURIComponent(r.success ?? "")}`);
                })
              }
            >
              Raise a purchase request for it
            </Button>
          </>
        ) : null}
        {canWithdraw ? (
          <Button variant="secondary" onClick={() => setSheet(true)}>
            Withdraw the request
          </Button>
        ) : null}
      </div>

      {sheet ? (
        <BottomSheet title={`Withdraw ${code}`} onClose={() => !busy && setSheet(false)} preventClose={busy}>
          <div className="flex flex-col gap-4">
            <TextAreaField label="Why?" rows={3} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} hint="Optional." />
            <Button
              variant="destructive"
              loading={busy}
              onClick={() =>
                start(async () => {
                  const r = await cancelMaterialRequest(id, reason);
                  setToast(r.error ? { tone: "error", text: r.error } : { tone: "success", text: r.success ?? "Withdrawn." });
                  if (!r.error) setSheet(false);
                })
              }
            >
              Withdraw
            </Button>
          </div>
        </BottomSheet>
      ) : null}

      {toast ? (
        <div className="pointer-events-none fixed inset-x-3 bottom-[calc(24px+env(safe-area-inset-bottom))] z-40 mx-auto max-w-[456px]">
          <div className="pointer-events-auto">
            <Toast tone={toast.tone} onDismiss={() => setToast(null)}>
              {toast.text}
            </Toast>
          </div>
        </div>
      ) : null}
    </>
  );
}
