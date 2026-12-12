"use client";

import { useMoney } from "@/components/org-format";
import { useRef, useState, useTransition, type ReactNode } from "react";
import { FormProvider, useFormContext, useWatch, type FieldPath } from "react-hook-form";
import { z } from "zod";
import { Check, FileText, Paperclip, Plus, X } from "lucide-react";
import { FormCheckbox, FormDate, FormRootError, FormSelect, FormText, FormTextarea, useFieldError } from "@/components/form/fields";
import { useZodForm } from "@/components/form/use-zod-form";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { TextField, inputClass } from "@/components/ui/field";
import { formatDate } from "@/lib/dates";
import { parseAmount, quoteTotals } from "@/lib/procurement";
import { fileProblem, fileSize } from "@/lib/procurement-files";
import { addVendorForQuotation, saveQuotation } from "@/lib/quotation-actions";
import type { Quotation, RequisitionDetail } from "@/lib/requisitions-server";
import { QUOTATION_STEP_FIELDS, checkQuotation, quotationObject } from "@/lib/schemas/quotation";
import { cn } from "cn";
import { uploadProcurementFile } from "../procurement-files-panel";

type Notice = { error: string | null; success: string | null };
type Vendor = { id: string; name: string };

const NEW_VENDOR = "__new";
const STEPS = ["Vendor", "Prices", "Terms", "Quotation file", "Review"] as const;
type Step = 0 | 1 | 2 | 3 | 4;

/** The wizard's rules: the quotation's (shared with saveQuotation), plus the
 *  vendor being chosen from the list and the file (or "no file"). */
function wizardSchema(hasFileAlready: boolean) {
  return quotationObject.extend({ file: z.custom<File | null>(() => true), noFile: z.boolean() }).superRefine((q, ctx) => {
    checkQuotation(q, ctx);
    if (q.vendorId === NEW_VENDOR) {
      ctx.addIssue({ code: "custom", path: ["vendorId"], message: "Add the new vendor first (the button under its details), or choose one from the list." });
    }
    if (q.file) {
      const p = fileProblem(q.file);
      if (p) ctx.addIssue({ code: "custom", path: ["file"], message: p });
    } else if (!q.noFile && !hasFileAlready) {
      ctx.addIssue({ code: "custom", path: ["file"], message: "Attach the vendor's quotation, or tick that there is no file." });
    }
  });
}
type WizardValues = z.input<ReturnType<typeof wizardSchema>>;

/**
 * Add or change a quotation as short steps (owner, 10-12-2026): the vendor,
 * the prices, the terms, the vendor's quotation file, then a review. One
 * React Hook Form across the steps: each field shows its own problem, each
 * step is checked before Continue, Back keeps everything. Changing a
 * quotation opens at the review.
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
  const { amount } = useMoney();
  const taken = new Set(req.quotations.filter((q) => q.status === "received" && q.id !== quote?.id).map((q) => q.vendorId));
  const choices = vendors.filter((v) => !taken.has(v.id));
  const existingFiles = (quote?.files ?? []).filter((f) => f.kind === "quotation" || f.kind === "other");
  const [schema] = useState(() => wizardSchema(existingFiles.length > 0));

  const form = useZodForm<WizardValues>(schema, {
    vendorId: quote?.vendorId ?? "",
    vendorRef: quote?.vendorRef ?? "",
    quotedOn: quote?.quotedOn ? formatDate(quote.quotedOn) : "",
    validUntil: quote?.validUntil ? formatDate(quote.validUntil) : "",
    deliveryDays: quote?.deliveryDays === null || !quote ? "" : String(quote.deliveryDays),
    terms: quote?.terms ?? "",
    notes: quote?.notes ?? "",
    matchesSpec: quote?.matchesSpec ?? true,
    lines: req.items.map((i) => {
      const l = quote?.lines.find((x) => x.requisitionItemId === i.id);
      return { requisitionItemId: i.id, unitPrice: l ? String(l.unitPrice) : "", taxPercent: l ? String(l.taxPercent) : "" };
    }),
    file: null,
    noFile: false,
  });
  const { control, trigger, setValue, getValues, setError, clearErrors } = form;
  const values = useWatch({ control }) as WizardValues;

  const [step, setStep] = useState<Step>(quote ? 4 : 0);
  // The step whose Continue was refused, for "Fix the marked fields".
  const [blocked, setBlocked] = useState<number | null>(null);
  const [newVendor, setNewVendor] = useState({ name: "", contactPerson: "", phone: "", email: "" });
  const [addingVendor, startAddingVendor] = useTransition();
  const fileInput = useRef<HTMLInputElement>(null);
  // Saved, but the file didn't go on: the quotation's id, to try the upload again.
  const [savedId, setSavedId] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const lines = values.lines ?? [];
  const totals = quoteTotals(
    lines.map((l, i) => {
      const p = parseAmount(l?.unitPrice ?? "");
      const t = Number((l?.taxPercent ?? "").replace(/[%\s]/g, "") || 0);
      return { quantity: req.items[i].quantity, unitPrice: typeof p === "number" ? p : 0, taxPercent: Number.isFinite(t) ? t : 0 };
    }),
  );

  const stepFields = (s: number) => QUOTATION_STEP_FIELDS[s] as readonly FieldPath<WizardValues>[];
  async function stepOk(s: number): Promise<boolean> {
    const fields = stepFields(s);
    return fields.length === 0 || (await trigger([...fields]));
  }

  /** Move to a step; going forward checks each step on the way. */
  async function go(next: number) {
    if (next > step) {
      for (let i = step; i < next; i++) {
        if (!(await stepOk(i))) {
          setBlocked(i);
          setStep(i as Step);
          return;
        }
      }
    }
    setBlocked(null);
    setStep(next as Step);
  }

  async function attach(id: string, file: File | null): Promise<boolean> {
    if (!file) return true;
    const failed = await uploadProcurementFile({ table: "quotations", recordId: id, kind: "quotation", file });
    if (failed) {
      setSavedId(id);
      setError("root.server", { message: `The quotation is saved, but the file wasn't attached: ${failed}` });
      return false;
    }
    return true;
  }

  async function save() {
    // Every step must pass; the first that doesn't opens with its problems.
    for (let i = 0; i < 4; i++) {
      if (!(await stepOk(i))) {
        setBlocked(i);
        setStep(i as Step);
        return;
      }
    }
    clearErrors("root.server");
    const v = getValues();
    start(async () => {
      if (savedId) {
        // Only the upload is left.
        if (await attach(savedId, v.file)) onDone({ error: null, success: "Quotation added, with its file." });
        return;
      }
      const r = await saveQuotation({
        id: quote?.id ?? null,
        requisitionId: req.id,
        vendorId: v.vendorId,
        vendorRef: v.vendorRef,
        quotedOn: v.quotedOn,
        validUntil: v.validUntil,
        deliveryDays: v.deliveryDays,
        terms: v.terms,
        matchesSpec: v.matchesSpec,
        notes: v.notes,
        lines: v.lines,
      });
      if (r.error) return setError("root.server", { message: r.error });
      const id = r.id ?? quote?.id;
      if (id && !(await attach(id, v.file))) return;
      onDone({ error: null, success: v.file ? `${r.success?.replace(/\.$/, "") ?? "Quotation saved"}, with its file.` : r.success });
    });
  }

  const vendorName = vendors.find((v) => v.id === values.vendorId)?.name ?? "—";
  const errors = form.formState.errors;
  const stepHasErrors = (s: number) => stepFields(s).some((f) => f in errors);
  const showNote = blocked === step && stepHasErrors(step);
  const fileError = useFieldError("file", control);

  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent size="lg">
        <FormProvider {...form}>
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
                    onClick={() => void go(i)}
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
            <FormRootError fallback={showNote ? "Fix the marked fields to continue." : null} />

            {step === 0 && (
              <>
                <div className="grid gap-3 sm:grid-cols-2">
                  <FormSelect
                    label="Vendor"
                    name="vendorId"
                    options={[{ value: "", label: "Choose the vendor" }, ...choices.map((v) => ({ value: v.id, label: v.name })), { value: NEW_VENDOR, label: "+ Add a new vendor…" }]}
                    help={taken.size ? "Vendors who already quoted aren't listed." : undefined}
                  />
                  <FormText label="Vendor's reference" name="vendorRef" optional maxLength={80} />
                  <FormDate label="Quoted on" name="quotedOn" optional />
                  <FormDate label="Valid until" name="validUntil" optional />
                  <FormText label="Delivery (days)" name="deliveryDays" optional inputMode="numeric" />
                </div>
                {values.vendorId === NEW_VENDOR && (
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
                            if (r.error || !r.vendor) return setError("root.server", { message: r.error ?? "That didn't work. Try again." });
                            onVendorAdded(r.vendor);
                            setValue("vendorId", r.vendor.id, { shouldValidate: true });
                            setNewVendor({ name: "", contactPerson: "", phone: "", email: "" });
                            clearErrors("root.server");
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
                {req.items.map((item, i) => (
                  <PriceRow key={item.id} index={i} label={item.description} detail={`× ${item.quantity} ${item.unit}`} />
                ))}
                <p className="text-right text-small text-text-2 tabular-nums">
                  {currency} {amount(totals.subtotal)} + tax {amount(totals.tax)} ={" "}
                  <span className="font-semibold text-text">
                    {currency} {amount(totals.total)}
                  </span>
                </p>
              </fieldset>
            )}

            {step === 2 && (
              <>
                <FormCheckbox name="matchesSpec" label="Meets the specification" description="Untick if it offers a different make, size or model." />
                <FormTextarea label="The vendor's terms" name="terms" optional maxLength={2000} placeholder="Payment, warranty, installation, what they will deliver (warranty card, manual…)" />
                <FormTextarea label="Notes" name="notes" optional maxLength={2000} />
              </>
            )}

            {step === 3 && (
              <div className="flex flex-col gap-3">
                {existingFiles.length > 0 && <p className="text-small text-text-2">Already attached: {existingFiles.map((f) => f.name).join(", ")}. You can add another.</p>}
                <div className="flex flex-wrap items-center gap-3 rounded-sm border border-dashed border-border-strong p-4">
                  {values.file ? (
                    <span className="flex min-w-0 flex-1 items-center gap-2 text-[13.5px]">
                      <FileText aria-hidden className="size-4 flex-none text-text-3" />
                      <span className="min-w-0 truncate">{values.file.name}</span>
                      <span className="text-xs text-text-3">{fileSize(values.file.size)}</span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Remove ${values.file.name}`}
                        disabled={savedId !== null}
                        onClick={() => setValue("file", null, { shouldValidate: true })}
                      >
                        <X aria-hidden />
                      </Button>
                    </span>
                  ) : (
                    <span className="flex-1 text-small text-text-3">The vendor&apos;s quotation: PDF or a photo (JPEG, PNG or WebP), up to 25 MB.</span>
                  )}
                  <Button type="button" variant="secondary" size="sm" disabled={savedId !== null} onClick={() => fileInput.current?.click()}>
                    <Paperclip aria-hidden /> {values.file ? "Choose another" : "Choose the file"}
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
                        setValue("noFile", false);
                        setValue("file", f, { shouldValidate: true });
                      }
                    }}
                  />
                </div>
                {fileError && <p className="text-xs font-medium text-danger">{fileError}</p>}
                {existingFiles.length === 0 && (
                  <label className="flex items-center gap-2 text-[13.5px]">
                    <input
                      type="checkbox"
                      checked={Boolean(values.noFile)}
                      disabled={Boolean(values.file)}
                      onChange={(e) => {
                        setValue("noFile", e.target.checked);
                        void trigger("file");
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
                <Fact label="Vendor">{[vendorName, values.vendorRef && `ref. ${values.vendorRef}`].filter(Boolean).join(" · ")}</Fact>
                <Fact label="Quoted on">{values.quotedOn || "—"}</Fact>
                <Fact label="Valid until">{values.validUntil || "—"}</Fact>
                <Fact label="Delivery">{values.deliveryDays ? `${values.deliveryDays} days` : "—"}</Fact>
                <Fact label="Prices">
                  <ul className="flex flex-col gap-0.5">
                    {req.items.map((item, i) => (
                      <li key={item.id} className="tabular-nums">
                        {item.description} × {item.quantity}: {currency} {lines[i]?.unitPrice || "—"}
                        {lines[i]?.taxPercent ? ` + ${lines[i]?.taxPercent}% tax` : ""}
                      </li>
                    ))}
                    <li className="font-semibold tabular-nums">
                      Total {currency} {amount(totals.total)}
                    </li>
                  </ul>
                </Fact>
                <Fact label="Specification">{values.matchesSpec ? "Meets it" : "Different from what was asked"}</Fact>
                <Fact label="Terms">{values.terms?.trim() || "—"}</Fact>
                <Fact label="Notes">{values.notes?.trim() || "—"}</Fact>
                <Fact label="Quotation file">{values.file ? values.file.name : existingFiles.length ? existingFiles.map((f) => f.name).join(", ") : "None (prices by phone or email)"}</Fact>
              </dl>
            )}
          </div>

          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose} disabled={pending}>
              {savedId ? "Close" : "Cancel"}
            </Button>
            <span className="flex-1" />
            {step > 0 && !savedId && (
              <Button type="button" variant="secondary" onClick={() => void go(step - 1)} disabled={pending}>
                Back
              </Button>
            )}
            {step < 4 ? (
              <Button type="button" onClick={() => void go(step + 1)}>
                Continue
              </Button>
            ) : (
              <Button type="button" loading={pending} onClick={() => void save()}>
                {savedId ? "Try the upload again" : "Save quotation"}
              </Button>
            )}
          </DialogFooter>
        </FormProvider>
      </DialogContent>
    </Dialog>
  );
}

/** One item's price and tax, with its own problem under it. */
function PriceRow({ index, label, detail }: { index: number; label: string; detail: string }) {
  const priceError = useFieldError(`lines.${index}.unitPrice`);
  const taxError = useFieldError(`lines.${index}.taxPercent`);
  const problem = priceError ?? taxError;
  return (
    <div className="grid grid-cols-2 items-center gap-2 md:grid-cols-[1fr_120px_90px]">
      <span className="col-span-2 text-cell md:col-span-1">
        {label} <span className="text-text-3">{detail}</span>
      </span>
      <RowInput name={`lines.${index}.unitPrice`} label={`${label}: price each`} invalid={Boolean(priceError)} />
      <RowInput name={`lines.${index}.taxPercent`} label={`${label}: tax percent`} invalid={Boolean(taxError)} placeholder="0" />
      {problem && <p className="col-span-full text-xs font-medium text-danger">{problem}</p>}
    </div>
  );
}

function RowInput({ name, label, invalid, placeholder }: { name: string; label: string; invalid: boolean; placeholder?: string }) {
  const { register } = useFormContext();
  return <input aria-label={label} inputMode="decimal" aria-invalid={invalid || undefined} placeholder={placeholder} className={cn(inputClass, "tabular-nums")} {...register(name)} />;
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="contents">
      <dt className="text-text-3">{label}</dt>
      <dd className="min-w-0 break-words whitespace-pre-line max-sm:mb-1">{children}</dd>
    </div>
  );
}
