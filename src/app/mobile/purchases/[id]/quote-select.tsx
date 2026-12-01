"use client";

import { useState, useTransition } from "react";
import { BadgeCheck, Trophy } from "lucide-react";
import { BottomSheet, Button, TextAreaField, Toast } from "@/components/field";
import { formatDate, todayIso } from "@/lib/dates";
import { formatAmount } from "@/lib/money";
import { vendorRatingText, type VendorRating } from "@/lib/payments";
import { describeSpendChain, quoteExpired, type SpendStep } from "@/lib/procurement";
import { procurementFileHref } from "@/lib/procurement-files";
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
  vendorRating: VendorRating | null;
  terms: string | null;
  lines: { description: string; quantity: number; unit: string; unitPrice: number; taxPercent: number }[];
  files: { name: string; path: string }[];
};

/** The HOD selects one of the quotations the Procurement Executive sent
 *  (owner's workflow, 24-11-2026), with a reason; it then goes to the spend
 *  approvals set in "Who approves what". The HOD sees each line's price and
 *  can open the vendors' quotation files. */
export function QuoteSelect({
  quotes,
  cheapest,
  currency,
  spendSteps,
}: {
  quotes: Quote[];
  cheapest: string | null;
  currency: string;
  spendSteps: SpendStep[];
}) {
  const today = todayIso();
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
              {q.vendorRating ? <span className="text-sm text-text-2">Vendor&apos;s rating: {vendorRatingText(q.vendorRating)}</span> : null}
              {q.terms ? <span className="text-sm text-text-3">{q.terms}</span> : null}
              {quoteExpired(q.validUntil, today) ? <span className="text-sm font-medium text-warning-ink">This quotation has expired</span> : null}
              {q.id === cheapest ? (
                <span className="inline-flex items-center gap-1 text-sm font-medium text-success">
                  <Trophy className="h-4 w-4" aria-hidden /> Lowest that meets the specification
                </span>
              ) : null}
            </button>
            <details className="mt-1 px-1 text-sm">
              <summary className="cursor-pointer py-1 text-text-2">
                Prices per item{q.files.length ? ` · ${q.files.length} ${q.files.length === 1 ? "file" : "files"}` : ""}
              </summary>
              <ul className="m-0 flex list-none flex-col gap-1 p-0 pt-1">
                {q.lines.map((l, i) => (
                  <li key={i} className="flex justify-between gap-2">
                    <span>
                      {l.quantity} {l.unit} {l.description}
                    </span>
                    <span className="tabular-nums">
                      {currency} {formatAmount(l.unitPrice)} each{l.taxPercent ? ` +${l.taxPercent}%` : ""}
                    </span>
                  </li>
                ))}
              </ul>
              {q.files.length ? (
                <ul className="m-0 flex list-none flex-col gap-1 p-0 pt-2">
                  {q.files.map((f) => (
                    <li key={f.path}>
                      <a href={procurementFileHref(f.path)} target="_blank" rel="noreferrer" className="font-medium text-primary-ink">
                        {f.name}
                      </a>
                    </li>
                  ))}
                </ul>
              ) : null}
            </details>
          </li>
        ))}
      </ul>

      {picked ? (
        <BottomSheet title={`Select ${picked.vendorName}?`} onClose={() => !busy && setPicked(null)} preventClose={busy}>
          <div className="flex flex-col gap-4">
            <p className="m-0 text-[15px] text-text-2">
              {currency} {formatAmount(picked.total)}. {describeSpendChain(spendSteps, picked.total)}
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
