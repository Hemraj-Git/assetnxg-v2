"use client";

import { useRef, useState, useTransition, type ReactNode } from "react";
import { Check, FileText, Paperclip, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DateField } from "@/components/ui/date-field";
import { FormMessage, SelectField, TextField, inputClass } from "@/components/ui/field";
import { daysBetween, formatDate, parseDisplayDate } from "@/lib/dates";
import { formatAmount } from "@/lib/money";
import { parseAmount, quoteLineProblem, quoteTotals, type QuoteLineDraft } from "@/lib/procurement";
import { fileProblem, fileSize } from "@/lib/procurement-files";
import { addVendorForQuotation, saveQuotation } from "@/lib/quotation-actions";
import type { Quotation, RequisitionDetail } from "@/lib/requisitions-server";
import { cn } from "cn";
import { uploadProcurementFile } from "../procurement-files-panel";

type Notice = { error: string | null; success: string | null };
type Vendor = { id: string; name: string };
type Errors = Record<string, string>;

const NEW_VENDOR = "__new";
const STEPS = ["Vendor", "Prices", "Terms", "Quotation file", "Review"] as const;
type Step = 0 | 1 | 2 | 3 | 4;

/**
 * Add or change a quotation as short steps (owner, 10-12-2026): the vendor,
 * the prices, the terms, the vendor's quotation file, then a review. The
 * file is attached here, not afterwards in the drawer. Each step is checked
 * before Continue; Back keeps everything. Changing a quotation opens at the
 * review.
 */
export function QuotationWizard({
  req,
  quote,
  vendors,
  onVendorAdded,
  currency,
  onClose,
  onDone,
}: {
  req: RequisitionDetail;
  quote: Quotation | null;
  vendors: Vendor[];
  onVendorAdded: (v: Vendor) => void;
  currency: string;
  onClose: () => void;
  onDone: (n: Notice) => void;
}) {
  const taken = new Set(req.quotations.filter((q) => q.status === "received" && q.id !== quote?.id).map((q) => q.vendorId));
  const choices = vendors.filter((v) => !taken.has(v.id));
  const [step, setStep] = useState<Step>(quote ? 4 : 0);
  const [tried, setTried] = useState<ReadonlySet<number>>(new Set());
  const [touched, setTouched] = useState<ReadonlySet<string>>(new Set());
  const touch = (k: string) => setTouched((s) => (s.has(k) ? s : new Set(s).add(k)));

  const [vendorId, setVendorId] = useState(quote?.vendorId ?? "");
  const [vendorRef, setVendorRef] = useState(quote?.vendorRef ?? "");
  const [newVendor, setNewVendor] = useState({ name: "", contactPerson: "", phone: "", email: "" });
  const [addingVendor, startAddingVendor] = useTransition();
  const [quotedOn, setQuotedOn] = useState(quote?.quotedOn ? formatDate(quote.quotedOn) : "");
  const [validUntil, setValidUntil] = useState(quote?.validUntil ? formatDate(quote.validUntil) : "");
  const [deliveryDays, setDeliveryDays] = useState(quote?.deliveryDays === null || !quote ? "" : String(quote.deliveryDays));
  const [terms, setTerms] = useState(quote?.terms ?? "");
  const [notes, setNotes] = useState(quote?.notes ?? "");
  const [matchesSpec, setMatchesSpec] = useState(quote?.matchesSpec ?? true);
  const [lines, setLines] = useState<QuoteLineDraft[]>(
    req.items.map((i) => {
      const l = quote?.lines.find((x) => x.requisitionItemId === i.id);
      return { requisitionItemId: i.id, unitPrice: l ? String(l.unitPrice) : "", taxPercent: l ? String(l.taxPercent) : "" };
    }),
  );
  const existingFiles = (quote?.files ?? []).filter((f) => f.kind === "quotation" || f.kind === "other");
  const [file, setFile] = useState<File | null>(null);
  const [noFile, setNoFile] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const [error, setError] = useState<string | null>(null);
  // Saved, but the file didn't go on: the quotation's id, to try the upload again.
  const [savedId, setSavedId] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const totals = quoteTotals(
    lines.map((l, i) => {
      const p = parseAmount(l.unitPrice);
      const t = Number(l.taxPercent.replace(/[%\s]/g, "") || 0);
      return { quantity: req.items[i].quantity, unitPrice: typeof p === "number" ? p : 0, taxPercent: Number.isFinite(t) ? t : 0 };
    }),
  );
  const setLine = (i: number, patch: Partial<QuoteLineDraft>) => {
    setLines((l) => l.map((x, j) => (j === i ? { ...x, ...patch } : x)));
    touch(`line:${i}`);
  };

  // ───────────── Problems by step ─────────────
  const problems: Errors[] = (() => {
    const vendor: Errors = {};
    if (!vendorId) vendor.vendor = "Choose the vendor.";
    else if (vendorId === NEW_VENDOR) vendor.vendor = "Add the new vendor first (the button under its details), or choose one from the list.";
    const q = quotedOn.trim() ? parseDisplayDate(quotedOn) : "";
    const v = validUntil.trim() ? parseDisplayDate(validUntil) : "";
    if (q === null) vendor.quotedOn = "Enter the date as DD-MM-YYYY.";
    if (v === null) vendor.validUntil = "Enter the date as DD-MM-YYYY.";
    else if (q && v && daysBetween(q, v) < 0) vendor.validUntil = "It can't end before the quotation date.";
    const d = deliveryDays.trim();
    if (d && (!/^\d{1,4}$/.test(d) || Number(d) > 3650)) vendor.deliveryDays = "Enter a number of days.";

    const prices: Errors = {};
    lines.forEach((l, i) => {
      const p = quoteLineProblem(l);
      if (p) prices[`line:${i}`] = p;
    });

    const termsStep: Errors = {};
    if (vendorRef.trim().length > 80) vendor.vendorRef = "Keep it under 80 characters.";
    if (terms.trim().length > 2000) termsStep.terms = "Keep it under 2,000 characters.";
    if (notes.trim().length > 2000) termsStep.notes = "Keep it under 2,000 characters.";

    const fileStep: Errors = {};
    if (file) {
      const p = fileProblem(file);
      if (p) fileStep.file = p;
    } else if (!noFile && existingFiles.length === 0) {
      fileStep.file = "Attach the vendor's quotation, or tick that there is no file.";
    }
    return [vendor, prices, termsStep, fileStep, {}];
  })();
  const err = (s: number, k: string) => ((tried.has(s) || touched.has(k)) && problems[s][k]) || undefined;
  const has = (s: number) => Object.keys(problems[s]).length > 0;

  function go(next: number) {
    if (next > step) {
      for (let i = step; i < next; i++) {
        if (has(i)) {
          setTried((t) => new Set(t).add(i));
          setStep(i as Step);
          return;
        }
      }
    }
    setStep(next as Step);
  }

  async function attach(id: string): Promise<boolean> {
    if (!file) return true;
    const failed = await uploadProcurementFile({ table: "quotations", recordId: id, kind: "quotation", file });
    if (failed) {
      setSavedId(id);
      setError(`The quotation is saved, but the file wasn't attached: ${failed}`);
      return false;
    }
    return true;
  }

  function save() {
    for (let i = 0; i < 4; i++) {
      if (has(i)) {
        setTried((t) => new Set(t).add(i));
        setStep(i as Step);
        return;
      }
    }
    setError(null);
    start(async () => {
      if (savedId) {
        // Only the upload is left.
        if (await attach(savedId)) onDone({ error: null, success: "Quotation added, with its file." });
        return;
      }
      const r = await saveQuotation({ id: quote?.id ?? null, requisitionId: req.id, vendorId, vendorRef, quotedOn, validUntil, deliveryDays, terms, matchesSpec, notes, lines });
      if (r.error) return setError(r.error);
      const id = r.id ?? quote?.id;
      if (id && !(await attach(id))) return;
      onDone({ error: null, success: file ? `${r.success?.replace(/\.$/, "") ?? "Quotation saved"}, with its file.` : r.success });
    });
  }

  const vendorName = vendors.find((v) => v.id === vendorId)?.name ?? "—";
  const showNote = tried.has(step) && has(step);

  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle className="text-card-title">{quote ? `Change ${quote.code}` : `Add a quotation for ${req.code}`}</DialogTitle>
          <DialogDescription>
            {quote && quote.id === req.chosenQuotationId
              ? "This is the selected quotation: if its total changes, the approvals run again."
              : "As the vendor quoted it. The number (QUO-…) is given when you save."}
          </DialogDescription>
        </DialogHeader>

        <ol aria-label="Steps" className="flex flex-wrap gap-1.5">
          {STEPS.map((label, i) => {
            const done = i < step;
            const current = i === step;
            return (
              <li key={label}>
                <button
                  type="button"
                  aria-current={current ? "step" : undefined}
                  disabled={savedId !== null}
                  onClick={() => go(i)}
                  className={cn("flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12.5px]", current ? "bg-primary-weak font-medium text-primary-ink" : "text-text-2 hover:bg-sunken")}
                >
                  <span
                    aria-hidden
                    className={cn(
                      "flex size-5 items-center justify-center rounded-full border text-[11px] font-semibold",
                      done ? "border-primary bg-primary text-on-primary" : current ? "border-primary text-primary-ink" : "border-border-strong text-text-3",
                    )}
                  >
                    {done ? <Check className="size-3" /> : i + 1}
                  </span>
                  {label}
                </button>
              </li>
            );
          })}
        </ol>

        <div className="flex flex-col gap-4">
          {(error || showNote) && <FormMessage tone="error">{error ?? "Fix the marked fields to continue."}</FormMessage>}

          {step === 0 && (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <SelectField
                  label="Vendor"
                  name="quo-vendor"
                  value={vendorId}
                  error={err(0, "vendor")}
                  onChange={(e) => {
                    setVendorId(e.target.value);
                    touch("vendor");
                  }}
                  options={[
                    { value: "", label: "Choose the vendor" },
                    ...choices.map((v) => ({ value: v.id, label: v.name })),
                    { value: NEW_VENDOR, label: "+ Add a new vendor…" },
                  ]}
                  help={taken.size ? "Vendors who already quoted aren't listed." : undefined}
                />
                <TextField label="Vendor's reference" name="quo-ref" optional maxLength={80} value={vendorRef} error={err(0, "vendorRef")} onChange={(e) => setVendorRef(e.target.value)} />
                <DateField
                  label="Quoted on"
                  name="quo-on"
                  optional
                  value={quotedOn}
                  error={err(0, "quotedOn")}
                  onChange={(v) => {
                    setQuotedOn(v);
                    touch("quotedOn");
                  }}
                />
                <DateField
                  label="Valid until"
                  name="quo-until"
                  optional
                  value={validUntil}
                  error={err(0, "validUntil")}
                  onChange={(v) => {
                    setValidUntil(v);
                    touch("validUntil");
                  }}
                />
                <TextField
                  label="Delivery (days)"
                  name="quo-days"
                  optional
                  inputMode="numeric"
                  value={deliveryDays}
                  error={err(0, "deliveryDays")}
                  onChange={(e) => {
                    setDeliveryDays(e.target.value);
                    touch("deliveryDays");
                  }}
                />
              </div>
              {vendorId === NEW_VENDOR && (
                <fieldset className="flex flex-col gap-3 rounded-sm border border-border bg-sunken p-3">
                  <legend className="px-1 text-[13px] font-medium">New vendor</legend>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <TextField label="Name" name="nv-name" maxLength={120} value={newVendor.name} onChange={(e) => setNewVendor((v) => ({ ...v, name: e.target.value }))} />
                    <TextField label="Contact person" name="nv-contact" optional maxLength={120} value={newVendor.contactPerson} onChange={(e) => setNewVendor((v) => ({ ...v, contactPerson: e.target.value }))} />
                    <TextField label="Phone" name="nv-phone" type="tel" optional maxLength={20} value={newVendor.phone} onChange={(e) => setNewVendor((v) => ({ ...v, phone: e.target.value }))} />
                    <TextField label="Email" name="nv-email" type="email" optional maxLength={254} value={newVendor.email} onChange={(e) => setNewVendor((v) => ({ ...v, email: e.target.value }))} />
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      loading={addingVendor}
                      disabled={!newVendor.name.trim()}
                      onClick={() =>
                        startAddingVendor(async () => {
                          const r = await addVendorForQuotation(newVendor);
                          if (r.error || !r.vendor) return setError(r.error ?? "That didn't work. Try again.");
                          onVendorAdded(r.vendor);
                          setVendorId(r.vendor.id);
                          setNewVendor({ name: "", contactPerson: "", phone: "", email: "" });
                          setError(null);
                        })
                      }
                    >
                      <Plus aria-hidden /> Add vendor
                    </Button>
                    <span className="text-xs text-text-3">It joins the Vendors list; an Admin can add the rest of the details there.</span>
                  </div>
                </fieldset>
              )}
            </>
          )}

          {step === 1 && (
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-1 text-[13px] font-medium">Prices from {vendorName}</legend>
              <div className="hidden grid-cols-[1fr_120px_90px] gap-2 text-xs text-text-3 md:grid">
                <span>Item</span>
                <span>Price each ({currency})</span>
                <span>Tax %</span>
              </div>
              {req.items.map((item, i) => {
                const problem = err(1, `line:${i}`);
                return (
                  <div key={item.id} className="grid grid-cols-2 items-center gap-2 md:grid-cols-[1fr_120px_90px]">
                    <span className="col-span-2 text-cell md:col-span-1">
                      {item.description} <span className="text-text-3">× {item.quantity} {item.unit}</span>
                    </span>
                    <input
                      aria-label={`${item.description}: price each`}
                      inputMode="decimal"
                      aria-invalid={problem ? true : undefined}
                      className={cn(inputClass, "tabular-nums")}
                      value={lines[i].unitPrice}
                      onChange={(e) => setLine(i, { unitPrice: e.target.value })}
                    />
                    <input
                      aria-label={`${item.description}: tax percent`}
                      inputMode="decimal"
                      className={cn(inputClass, "tabular-nums")}
                      value={lines[i].taxPercent}
                      onChange={(e) => setLine(i, { taxPercent: e.target.value })}
                      placeholder="0"
                    />
                    {problem && <p className="col-span-full text-xs font-medium text-danger">{problem}</p>}
                  </div>
                );
              })}
              <p className="text-right text-small text-text-2 tabular-nums">
                {currency} {formatAmount(totals.subtotal)} + tax {formatAmount(totals.tax)} ={" "}
                <span className="font-semibold text-text">
                  {currency} {formatAmount(totals.total)}
                </span>
              </p>
            </fieldset>
          )}

          {step === 2 && (
            <>
              <label className="flex items-start gap-2 text-[13.5px]">
                <input type="checkbox" checked={matchesSpec} onChange={(e) => setMatchesSpec(e.target.checked)} className="mt-0.5 accent-(--color-primary)" />
                <span>
                  Meets the specification
                  <span className="block text-xs text-text-3">Untick if it offers a different make, size or model.</span>
                </span>
              </label>
              <Area label="The vendor's terms" id="quo-terms" value={terms} onChange={setTerms} error={err(2, "terms")} placeholder="Payment, warranty, installation, what they will deliver (warranty card, manual…)" />
              <Area label="Notes" id="quo-notes" value={notes} onChange={setNotes} error={err(2, "notes")} />
            </>
          )}

          {step === 3 && (
            <div className="flex flex-col gap-3">
              {existingFiles.length > 0 && (
                <p className="text-small text-text-2">
                  Already attached: {existingFiles.map((f) => f.name).join(", ")}. You can add another.
                </p>
              )}
              <div className="flex flex-wrap items-center gap-3 rounded-sm border border-dashed border-border-strong p-4">
                {file ? (
                  <span className="flex min-w-0 flex-1 items-center gap-2 text-[13.5px]">
                    <FileText aria-hidden className="size-4 flex-none text-text-3" />
                    <span className="min-w-0 truncate">{file.name}</span>
                    <span className="text-xs text-text-3">{fileSize(file.size)}</span>
                    <Button type="button" variant="ghost" size="icon-sm" aria-label={`Remove ${file.name}`} disabled={savedId !== null} onClick={() => setFile(null)}>
                      <X aria-hidden />
                    </Button>
                  </span>
                ) : (
                  <span className="flex-1 text-small text-text-3">The vendor&apos;s quotation: PDF or a photo (JPEG, PNG or WebP), up to 25 MB.</span>
                )}
                <Button type="button" variant="secondary" size="sm" disabled={savedId !== null} onClick={() => fileInput.current?.click()}>
                  <Paperclip aria-hidden /> {file ? "Choose another" : "Choose the file"}
                </Button>
                <input
                  ref={fileInput}
                  type="file"
                  accept="application/pdf,image/jpeg,image/png,image/webp"
                  className="hidden"
                  tabIndex={-1}
                  aria-hidden
                  onChange={(e) => {
                    const f = e.target.files?.[0] ?? null;
                    e.target.value = "";
                    if (f) {
                      setFile(f);
                      setNoFile(false);
                      touch("file");
                    }
                  }}
                />
              </div>
              {err(3, "file") && <p className="text-xs font-medium text-danger">{err(3, "file")}</p>}
              {existingFiles.length === 0 && (
                <label className="flex items-center gap-2 text-[13.5px]">
                  <input
                    type="checkbox"
                    checked={noFile}
                    disabled={Boolean(file)}
                    onChange={(e) => {
                      setNoFile(e.target.checked);
                      touch("file");
                    }}
                    className="accent-(--color-primary)"
                  />
                  No file: the prices came by phone or in the email&apos;s text
                </label>
              )}
            </div>
          )}

          {step === 4 && (
            <dl className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-2 text-cell max-sm:grid-cols-1">
              <Fact label="Vendor">{[vendorName, vendorRef && `ref. ${vendorRef}`].filter(Boolean).join(" · ")}</Fact>
              <Fact label="Quoted on">{quotedOn || "—"}</Fact>
              <Fact label="Valid until">{validUntil || "—"}</Fact>
              <Fact label="Delivery">{deliveryDays ? `${deliveryDays} days` : "—"}</Fact>
              <Fact label="Prices">
                <ul className="flex flex-col gap-0.5">
                  {req.items.map((item, i) => (
                    <li key={item.id} className="tabular-nums">
                      {item.description} × {item.quantity}: {currency} {lines[i].unitPrice || "—"}
                      {lines[i].taxPercent ? ` + ${lines[i].taxPercent}% tax` : ""}
                    </li>
                  ))}
                  <li className="font-semibold tabular-nums">
                    Total {currency} {formatAmount(totals.total)}
                  </li>
                </ul>
              </Fact>
              <Fact label="Specification">{matchesSpec ? "Meets it" : "Different from what was asked"}</Fact>
              <Fact label="Terms">{terms.trim() || "—"}</Fact>
              <Fact label="Notes">{notes.trim() || "—"}</Fact>
              <Fact label="Quotation file">{file ? file.name : existingFiles.length ? existingFiles.map((f) => f.name).join(", ") : "None (prices by phone or email)"}</Fact>
            </dl>
          )}
        </div>

        <DialogFooter>
          <Button type="button" variant="ghost" onClick={onClose} disabled={pending}>
            {savedId ? "Close" : "Cancel"}
          </Button>
          <span className="flex-1" />
          {step > 0 && !savedId && (
            <Button type="button" variant="secondary" onClick={() => go(step - 1)} disabled={pending}>
              Back
            </Button>
          )}
          {step < 4 ? (
            <Button type="button" onClick={() => go(step + 1)}>
              Continue
            </Button>
          ) : (
            <Button type="button" loading={pending} onClick={save}>
              {savedId ? "Try the upload again" : quote ? "Save quotation" : "Save quotation"}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Area({ label, id, value, onChange, error, placeholder }: { label: string; id: string; value: string; onChange: (v: string) => void; error?: string; placeholder?: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-[13px] font-medium">
        {label} <span className="text-xs font-normal text-text-3">(optional)</span>
      </label>
      <textarea
        id={id}
        rows={3}
        maxLength={2000}
        value={value}
        aria-invalid={error ? true : undefined}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className={cn(inputClass, "h-auto min-h-16 py-2")}
      />
      {error && <p className="text-xs font-medium text-danger">{error}</p>}
    </div>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="contents">
      <dt className="text-text-3">{label}</dt>
      <dd className="min-w-0 break-words whitespace-pre-line max-sm:mb-1">{children}</dd>
    </div>
  );
}
