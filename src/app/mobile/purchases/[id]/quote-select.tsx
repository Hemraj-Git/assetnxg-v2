"use client";

import { useState, useTransition } from "react";
import { BadgeCheck, Trophy } from "lucide-react";
import { BottomSheet, Button, TextAreaField, Toast } from "@/components/field";
import { formatDate } from "@/lib/dates";
import { formatAmount } from "@/lib/money";
import { chooseQuotation } from "@/lib/quotation-actions";
import { cn } from "cn";

type Quote = {
  id: string;
  code: string;
  vendorName: string;
  total: number;
  deliveryDays: number | null;
  validUntil: string | null;
  matchesSpec: boolean;
  terms: string | null;
};

/** The HOD selects one of the quotations the Procurement Executive sent
 *  (owner's workflow, 24-11-2026), with a reason. It then goes to the
 *  Procurement Manager, the Dean and, above ₹1,00,000, the Director. */
export function QuoteSelect({ quotes, cheapest, currency }: { quotes: Quote[]; cheapest: string | null; currency: string }) {
  const [picked, setPicked] = useState<Quote | null>(null);
  const [reason, setReason] = useState("");
  const [tried, setTried] = useState(false);
  const [toast, setToast] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  const [busy, start] = useTransition();

  const pick = (q: Quote) => {
    setPicked(q);
    setReason(q.id === cheapest ? "Lowest price that meets the specification" : "");
    setTried(false);
  };

  return (
    <>
      <p className="m-0 text-[15px] font-semibold text-primary-ink">Select the quotation to buy from.</p>
      <ul className="m-0 flex list-none flex-col gap-2 p-0 lg:grid lg:grid-cols-2 xl:grid-cols-3">
        {quotes.map((q) => (
          <li key={q.id}>
            <button
              type="button"
              onClick={() => pick(q)}
              className={cn(
                "flex h-full w-full flex-col gap-1 rounded-lg border border-border bg-surface p-3 text-left hover:bg-sunken active:bg-sunken",
                q.id === cheapest && "border-success",
              )}
            >
              <span className="flex items-center gap-2">
                <span className="flex-1 text-base font-semibold">{q.vendorName}</span>
                <span className="text-base font-semibold tabular-nums">
                  {currency} {formatAmount(q.total)}
                </span>
              </span>
              <span className="text-sm text-text-2">
                {[
                  q.deliveryDays === null ? null : `Delivery in ${q.deliveryDays} days`,
                  q.validUntil ? `valid until ${formatDate(q.validUntil)}` : null,
                  q.matchesSpec ? "meets the specification" : "doesn't fully meet the specification",
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
              {q.terms ? <span className="text-sm text-text-3">{q.terms}</span> : null}
              {q.id === cheapest ? (
                <span className="inline-flex items-center gap-1 text-sm font-medium text-success">
                  <Trophy className="h-4 w-4" aria-hidden /> Lowest that meets the specification
                </span>
              ) : null}
            </button>
          </li>
        ))}
      </ul>

      {picked ? (
        <BottomSheet title={`Select ${picked.vendorName}?`} onClose={() => !busy && setPicked(null)} preventClose={busy}>
          <div className="flex flex-col gap-4">
            <p className="m-0 text-[15px] text-text-2">
              {currency} {formatAmount(picked.total)}. It then goes to the Procurement Manager, the Dean and, above {currency} 1,00,000, the Director.
            </p>
            <TextAreaField
              label="Why this one?"
              required
              rows={3}
              maxLength={500}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              hint="Kept on record."
              error={tried && !reason.trim() ? "Say why, for the record." : undefined}
            />
            <Button
              icon={BadgeCheck}
              loading={busy}
              onClick={() => {
                setTried(true);
                if (!reason.trim()) return;
                start(async () => {
                  const r = await chooseQuotation(picked.id, reason);
                  setToast(r.error ? { tone: "error", text: r.error } : { tone: "success", text: r.success ?? "Selected." });
                  if (!r.error) setPicked(null);
                });
              }}
            >
              Select this one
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
