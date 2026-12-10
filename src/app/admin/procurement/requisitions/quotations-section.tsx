"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { BadgeCheck, Pencil, Plus, Send, Trophy, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { inputClass } from "@/components/ui/field";
import { formatDate, todayIso } from "@/lib/dates";
import { formatAmount } from "@/lib/money";
import { vendorRatingText } from "@/lib/payments";
import { cheapestMatching, describeSpendChain, quoteExpired } from "@/lib/procurement";
import { chooseQuotation, sendQuotationsToHod, withdrawQuotation } from "@/lib/quotation-actions";
import type { Quotation, RequisitionDetail } from "@/lib/requisitions-server";
import { cn } from "cn";
import { ProcurementFilesPanel } from "../procurement-files-panel";
import { QuotationWizard } from "./quotation-wizard";

type Notice = { error: string | null; success: string | null };
type Vendor = { id: string; name: string };

const OPEN_FOR_QUOTES = ["need_approved", "selection_pending", "spend_pending", "approved"];

/** Quotations for one requisition (owner's workflow, 24-11-2026): side by
 *  side per item, the totals, the selected one and why.
 *  Standard: the Executive (or PM) adds them and sends them to the HOD, who
 *  selects one. Urgent: the PM enters the vendor's prices and selects it.
 *  Everyone else who can see the requisition reads. */
export function QuotationsSection({
  req,
  vendors,
  canHandle,
  isPm,
  canSelect,
  currency,
  links,
  onNotice,
}: {
  /** Pages for adding and changing a quotation (the purchase file, owner 10-12-2026). */
  links?: { add: string; change: (quoteId: string) => string };
  req: RequisitionDetail;
  vendors: Vendor[];
  /** The Procurement Executive or Manager. */
  canHandle: boolean;
  /** The Procurement Manager (urgent: enters and selects the vendor). */
  isPm: boolean;
  /** The HOD (or stand-in) whose turn it is to select one. */
  canSelect: boolean;
  currency: string;
  onNotice: (n: Notice) => void;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState<{ quote: Quotation | null } | null>(null);
  const [choosing, setChoosing] = useState<Quotation | null>(null);
  const [withdrawing, setWithdrawing] = useState<Quotation | null>(null);
  const [busy, start] = useTransition();
  // Vendors added from the quotation form, until the page data has them.
  const [added, setAdded] = useState<Vendor[]>([]);
  const allVendors = [...vendors, ...added.filter((a) => !vendors.some((v) => v.id === a.id))].sort((a, b) =>
    a.name.localeCompare(b.name, "en", { sensitivity: "base" }),
  );

  const live = req.quotations.filter((q) => q.status === "received");
  const gone = req.quotations.filter((q) => q.status === "withdrawn");
  const cheapest = cheapestMatching(live);
  const open = OPEN_FOR_QUOTES.includes(req.status);
  // Once a purchase order is made from the selection, quotations are fixed
  // (cancel the purchase order first).
  const hasPo = req.purchaseOrder !== null;
  const editable = open && !hasPo && (req.urgent ? isPm : canHandle);
  const mayChoose =
    !hasPo &&
    (req.urgent ? isPm && ["need_approved", "spend_pending", "approved"].includes(req.status) : canSelect && req.status === "selection_pending");
  const today = todayIso();
  const canSend = canHandle && !req.urgent && req.status === "need_approved";

  if (!open && req.quotations.length === 0) {
    return (
      <p className="text-small text-text-3">
        {req.urgent
          ? "Once the HOD approves the need, the Procurement Manager selects the vendor."
          : "Quotations are collected once the HOD approves the need."}
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-small text-text-2">
          {req.urgent
            ? "Urgent: no quotation round. The Procurement Manager selects the vendor directly."
            : `${live.length} of at least ${req.minQuotes} ${req.minQuotes === 1 ? "quotation" : "quotations"}${
                req.status === "selection_pending" ? " · with the HOD to select one" : ""
              }`}
        </p>
        <span className="flex flex-wrap gap-2">
          {editable && (!req.urgent || live.length === 0) && (
            links ? (
              <Button size="sm" variant="secondary" asChild>
                <Link href={links.add}>
                  <Plus aria-hidden /> {req.urgent ? "Enter the vendor and prices" : "Add a quotation"}
                </Link>
              </Button>
            ) : (
              <Button size="sm" variant="secondary" onClick={() => setEditing({ quote: null })}>
                <Plus aria-hidden /> {req.urgent ? "Enter the vendor and prices" : "Add quotation"}
              </Button>
            )
          )}
          {canSend && (
            <Button
              size="sm"
              disabled={busy || live.length < req.minQuotes}
              title={live.length < req.minQuotes ? `Collect at least ${req.minQuotes} first` : undefined}
              onClick={() => start(async () => onNotice(await sendQuotationsToHod(req.id)))}
            >
              <Send aria-hidden /> Send to the HOD to select
            </Button>
          )}
        </span>
      </div>

      {live.length > 0 && (
        <div className="overflow-x-auto rounded-sm border border-border">
          <table className="w-full min-w-[420px] text-cell">
            <thead className="bg-sunken text-left text-xs text-text-3">
              <tr>
                <th className="px-2 py-1.5 font-normal">Item</th>
                {live.map((q) => (
                  <th key={q.id} className={cn("px-2 py-1.5 text-right font-normal", q.id === req.chosenQuotationId && "bg-success-tint")}>
                    <span className="block font-medium text-text">{q.vendorName}</span>
                    <span className="id">{q.code}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {req.items.map((i) => (
                <tr key={i.id} className="border-t border-border">
                  <td className="px-2 py-1.5">
                    {i.description} <span className="text-text-3">× {i.quantity}</span>
                  </td>
                  {live.map((q) => {
                    const l = q.lines.find((x) => x.requisitionItemId === i.id);
                    return (
                      <td key={q.id} className="px-2 py-1.5 text-right tabular-nums">
                        {l ? formatAmount(l.unitPrice) : "—"}
                        {l && l.taxPercent > 0 && <span className="block text-xs text-text-3">+{l.taxPercent}% tax</span>}
                      </td>
                    );
                  })}
                </tr>
              ))}
              <Row label="Before tax" quotes={live} chosen={req.chosenQuotationId} value={(q) => formatAmount(q.subtotal)} />
              <Row label="Tax" quotes={live} chosen={req.chosenQuotationId} value={(q) => formatAmount(q.tax)} />
              <Row label={`Total (${currency})`} strong quotes={live} chosen={req.chosenQuotationId} value={(q) => formatAmount(q.total)} />
              <Row label="Delivery" quotes={live} chosen={req.chosenQuotationId} value={(q) => (q.deliveryDays === null ? "—" : `${q.deliveryDays} days`)} />
              <Row
                label="Valid until"
                quotes={live}
                chosen={req.chosenQuotationId}
                value={(q) =>
                  q.validUntil ? (
                    quoteExpired(q.validUntil, today) ? (
                      <span className="font-medium text-warning-ink">Expired {formatDate(q.validUntil)}</span>
                    ) : (
                      formatDate(q.validUntil)
                    )
                  ) : (
                    "—"
                  )
                }
              />
              {live.some((q) => q.vendorRating) && (
                <Row
                  label="Vendor's rating"
                  quotes={live}
                  chosen={req.chosenQuotationId}
                  value={(q) => (q.vendorRating ? vendorRatingText(q.vendorRating) : "—")}
                />
              )}
              <Row
                label="Meets the specification"
                quotes={live}
                chosen={req.chosenQuotationId}
                value={(q) => (q.matchesSpec ? "Yes" : <span className="font-medium text-warning-ink">No</span>)}
              />
              <tr className="border-t border-border align-top">
                <td className="px-2 py-1.5 text-xs text-text-3">Terms and notes</td>
                {live.map((q) => (
                  <td key={q.id} className={cn("px-2 py-1.5 text-right text-xs text-text-2", q.id === req.chosenQuotationId && "bg-success-tint")}>
                    {[q.vendorRef && `Ref ${q.vendorRef}`, q.terms, q.notes].filter(Boolean).join(" · ") || "—"}
                  </td>
                ))}
              </tr>
              <tr className="border-t border-border">
                <td className="px-2 py-1.5" />
                {live.map((q) => (
                  <td key={q.id} className={cn("px-2 py-1.5 text-right", q.id === req.chosenQuotationId && "bg-success-tint")}>
                    <span className="flex flex-col items-end gap-1">
                      {q.id === req.chosenQuotationId ? (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-success-ink">
                          <BadgeCheck aria-hidden className="size-3.5" /> Selected
                        </span>
                      ) : q.id === cheapest ? (
                        <span className="inline-flex items-center gap-1 text-xs text-text-2">
                          <Trophy aria-hidden className="size-3.5" /> Lowest that meets the spec
                        </span>
                      ) : null}
                      {(editable || mayChoose) && (
                        <span className="flex gap-0.5">
                          {mayChoose && q.id !== req.chosenQuotationId && (
                            <Button size="sm" onClick={() => setChoosing(q)}>
                              {req.urgent ? "Select vendor" : "Select"}
                            </Button>
                          )}
                          {editable && (
                            <Button
                              size="icon-sm"
                              variant="ghost"
                              aria-label={`Change ${q.code}`}
                              onClick={() => (links ? router.push(links.change(q.id)) : setEditing({ quote: q }))}
                            >
                              <Pencil aria-hidden />
                            </Button>
                          )}
                          {editable && q.id !== req.chosenQuotationId && (
                            <Button size="icon-sm" variant="ghost" aria-label={`Withdraw ${q.code}`} onClick={() => setWithdrawing(q)}>
                              <X aria-hidden />
                            </Button>
                          )}
                        </span>
                      )}
                    </span>
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      )}

      {live.length > 0 && (
        <details className="text-small">
          <summary className="cursor-pointer text-text-2">The vendors&apos; quotation files ({live.reduce((n, q) => n + q.files.length, 0)})</summary>
          <div className="mt-2 flex flex-col gap-3">
            {canHandle && <p className="text-xs text-text-3">To attach another, use Change on the quotation (its Quotation file step).</p>}
            {live.map((q) => (
              <div key={q.id} className="flex flex-col gap-1">
                <span className="text-[13px] font-medium">
                  {q.vendorName} <span className="id text-text-3">{q.code}</span>
                </span>
                {/* Files are attached in the quotation's own steps (owner, 10-12-2026);
                    here they are opened. */}
                <ProcurementFilesPanel table="quotations" recordId={q.id} files={q.files} kinds={["quotation", "other"]} canAdd={false} />
              </div>
            ))}
          </div>
        </details>
      )}

      {req.chosenReason && (
        <p className="text-small text-text-2">
          <span className="font-medium text-text">Why this one:</span> {req.chosenReason}
          {req.chosenAt ? ` (${formatDate(req.chosenAt)})` : ""}
        </p>
      )}
      {gone.length > 0 && (
        <p className="text-small text-text-3">
          Withdrawn: {gone.map((q) => `${q.code} ${q.vendorName}${q.withdrawnReason ? ` (${q.withdrawnReason})` : ""}`).join("; ")}
        </p>
      )}

      {editing && (
        <QuotationWizard
          key={editing.quote?.id ?? "new"}
          req={req}
          quote={editing.quote}
          vendors={allVendors}
          onVendorAdded={(v) => setAdded((a) => [...a, v])}
          currency={currency}
          onClose={() => setEditing(null)}
          onDone={(n) => {
            setEditing(null);
            onNotice(n);
          }}
        />
      )}
      {choosing && (
        <ReasonDialog
          title={`Select ${choosing.vendorName}?`}
          description={`${
            quoteExpired(choosing.validUntil, today)
              ? `This quotation expired on ${formatDate(choosing.validUntil ?? "")}: check the vendor still holds the price. `
              : ""
          }${currency} ${formatAmount(choosing.total)}. ${describeSpendChain(req.spendSteps, choosing.total)}${
            req.chosenQuotationId ? " Approvals for the earlier selection no longer count." : ""
          }`}
          label={req.urgent ? "Why this vendor?" : "Why this quotation?"}
          placeholder={choosing.id === cheapest ? "Lowest price that meets the specification" : "e.g. the only one that can deliver in time"}
          required
          button="Select"
          pending={busy}
          onClose={() => setChoosing(null)}
          onConfirm={(reason) =>
            start(async () => {
              const r = await chooseQuotation(choosing.id, reason);
              onNotice(r);
              if (!r.error) setChoosing(null);
            })
          }
        />
      )}
      {withdrawing && (
        <ReasonDialog
          title={`Withdraw ${withdrawing.code}?`}
          description="It stays on record, marked withdrawn, and no longer counts towards the minimum."
          label="Why? (optional)"
          button="Withdraw"
          destructive
          pending={busy}
          onClose={() => setWithdrawing(null)}
          onConfirm={(reason) =>
            start(async () => {
              const r = await withdrawQuotation(withdrawing.id, reason);
              onNotice(r);
              if (!r.error) setWithdrawing(null);
            })
          }
        />
      )}
    </div>
  );
}

function Row({
  label,
  quotes,
  chosen,
  value,
  strong,
}: {
  label: string;
  quotes: Quotation[];
  chosen: string | null;
  value: (q: Quotation) => React.ReactNode;
  strong?: boolean;
}) {
  return (
    <tr className="border-t border-border">
      <td className={cn("px-2 py-1.5 text-xs", strong ? "font-semibold text-text" : "text-text-3")}>{label}</td>
      {quotes.map((q) => (
        <td key={q.id} className={cn("px-2 py-1.5 text-right tabular-nums", strong && "font-semibold", q.id === chosen && "bg-success-tint")}>
          {value(q)}
        </td>
      ))}
    </tr>
  );
}

function ReasonDialog({
  title,
  description,
  label,
  placeholder,
  required,
  button,
  destructive,
  pending,
  onClose,
  onConfirm,
}: {
  title: string;
  description: string;
  label: string;
  placeholder?: string;
  required?: boolean;
  button: string;
  destructive?: boolean;
  pending: boolean;
  onClose: () => void;
  onConfirm: (reason: string) => void;
}) {
  const [reason, setReason] = useState("");
  const [tried, setTried] = useState(false);
  const missing = Boolean(required) && !reason.trim();
  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle className="text-card-title">{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="reason" className="text-[13px] font-medium">
            {label}
          </label>
          <textarea id="reason" rows={3} maxLength={500} value={reason} placeholder={placeholder} onChange={(e) => setReason(e.target.value)} aria-invalid={tried && missing ? true : undefined} className={cn(inputClass, "h-auto min-h-20 py-2")} />
          {tried && missing && <p className="text-xs font-medium text-danger">Say why, for the record.</p>}
        </div>
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={onClose} disabled={pending}>
            Cancel
          </Button>
          <Button
            type="button"
            variant={destructive ? "destructive" : "default"}
            loading={pending}
            onClick={() => {
              setTried(true);
              if (!missing) onConfirm(reason);
            }}
          >
            {button}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
