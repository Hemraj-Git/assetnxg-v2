"use client";

import { useState, useTransition } from "react";
import { CircleAlert, CircleCheck } from "lucide-react";
import { BottomSheet, Button, TextAreaField, Toast } from "@/components/field";
import { checkReceipt } from "@/lib/receipt-actions";

/** The requester's check of goods received (5.8): all as ordered, or what
 *  is wrong. */
export function ReceiptCheck({ id, code }: { id: string; code: string }) {
  const [problem, setProblem] = useState(false);
  const [remarks, setRemarks] = useState("");
  const [tried, setTried] = useState(false);
  const [toast, setToast] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  const [busy, start] = useTransition();

  const send = (ok: boolean) =>
    start(async () => {
      const r = await checkReceipt(id, "requester", ok, remarks);
      setToast(r.error ? { tone: "error", text: r.error } : { tone: "success", text: r.success ?? "Checked." });
      if (!r.error) setProblem(false);
    });

  return (
    <>
      <div className="grid grid-cols-2 gap-2">
        <Button icon={CircleCheck} loading={busy} onClick={() => send(true)}>
          All as ordered
        </Button>
        <Button variant="secondary" icon={CircleAlert} onClick={() => setProblem(true)}>
          A problem
        </Button>
      </div>
      {problem ? (
        <BottomSheet title={`What's wrong with ${code}?`} onClose={() => !busy && setProblem(false)} preventClose={busy}>
          <div className="flex flex-col gap-4">
            <TextAreaField
              label="What is wrong?"
              required
              rows={3}
              maxLength={1000}
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              hint="E.g. wrong model, damaged, fewer than delivered. The procurement team sees this."
              error={tried && !remarks.trim() ? "Say what is wrong." : undefined}
            />
            <Button
              loading={busy}
              onClick={() => {
                setTried(true);
                if (remarks.trim()) send(false);
              }}
            >
              Send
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
