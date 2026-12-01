"use client";

import { useState, useTransition } from "react";
import { Check, Undo2, X } from "lucide-react";
import { BottomSheet, Button, TextAreaField, Toast } from "@/components/field";
import { decidePayment } from "@/lib/payment-actions";

type Decision = "approve" | "send_back" | "reject";
const SHEET: Record<Decision, { title: string; label: string; button: string; required: boolean; hint: string }> = {
  approve: { title: "Approve", label: "Remarks", button: "Approve", required: false, hint: "Optional." },
  send_back: { title: "Send back", label: "What should change?", button: "Send back", required: true, hint: "It goes back to the Procurement Manager." },
  reject: { title: "Reject", label: "Why is it rejected?", button: "Reject", required: true, hint: "The Procurement Manager sees this." },
};

export function PaymentDecision({ code, approvalId, amount, vendor }: { code: string; approvalId: string; amount: string; vendor: string }) {
  const [sheet, setSheet] = useState<Decision | null>(null);
  const [remarks, setRemarks] = useState("");
  const [tried, setTried] = useState(false);
  const [toast, setToast] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  const [busy, start] = useTransition();
  const t = sheet ? SHEET[sheet] : null;
  const open = (d: Decision) => {
    setRemarks("");
    setTried(false);
    setSheet(d);
  };
  return (
    <>
      <div className="flex flex-col gap-2">
        <Button icon={Check} onClick={() => open("approve")}>
          Approve {amount}
        </Button>
        <div className="grid grid-cols-2 gap-2">
          <Button variant="secondary" icon={Undo2} onClick={() => open("send_back")}>
            Send back
          </Button>
          <Button variant="secondary" icon={X} onClick={() => open("reject")}>
            Reject
          </Button>
        </div>
      </div>
      {sheet && t ? (
        <BottomSheet title={`${t.title} ${code}`} onClose={() => !busy && setSheet(null)} preventClose={busy}>
          <div className="flex flex-col gap-4">
            <p className="m-0 text-base">
              {amount} to {vendor}
            </p>
            <TextAreaField
              label={t.label}
              required={t.required}
              rows={3}
              maxLength={1000}
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              hint={t.hint}
              error={tried && t.required && !remarks.trim() ? "Say why, so they know what to change." : undefined}
            />
            <Button
              variant={sheet === "reject" ? "destructive" : "primary"}
              loading={busy}
              onClick={() => {
                setTried(true);
                if (t.required && !remarks.trim()) return;
                start(async () => {
                  const r = await decidePayment(approvalId, sheet, remarks);
                  setToast(r.error ? { tone: "error", text: r.error } : { tone: "success", text: r.success ?? "Done." });
                  if (!r.error) setSheet(null);
                });
              }}
            >
              {t.button}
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
