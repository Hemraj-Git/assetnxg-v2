"use client";

import { useMoney } from "@/components/org-format";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { FormProvider, useFieldArray, useWatch } from "react-hook-form";
import { Plus, Send, Trash2, Zap } from "lucide-react";
import { Button, Card, ScreenHeader, SettingRow, StickyActionBar, TextButton, Toast, Toggle, SegmentedControl } from "@/components/field";
import { PhoneDate, PhoneSelect, PhoneText, PhoneTextArea } from "@/components/form/phone-fields";
import { useFieldError } from "@/components/form/fields";
import { useZodForm } from "@/components/form/use-zod-form";
import { URGENT_BASIS_LABEL, itemsTotal, type ItemDraft, type UrgentBasis, ITEM_TYPE_HINT, type ItemType, type RequestKind } from "@/lib/procurement";
import { saveRequisition } from "@/lib/requisition-actions";
import { requisitionFields, type RequisitionFields } from "@/lib/schemas/requisition";

type Editing = {
  id: string;
  code: string;
  returned: boolean;
  title: string;
  justification: string;
  neededBy: string;
  kind: RequestKind;
  items: ItemDraft[];
  urgent: boolean;
  urgentBasis: UrgentBasis | "";
  urgentImpact: string;
};

const blank = (kind: RequestKind = "goods"): ItemDraft =>
  kind === "service"
    ? { description: "", specs: "", quantity: "1", unit: "job", estUnitCost: "", itemType: "service" }
    : { description: "", specs: "", quantity: "1", unit: "nos", estUnitCost: "", itemType: "consumable" };

/** A purchase request from the phone: the same form rules as the desk's
 *  (src/lib/schemas/requisition.ts), with React Hook Form. */
export function PurchaseForm({
  currency,
  editing,
}: {
  currency: string;
  editing: Editing | null;
}) {
  const { amount } = useMoney();
  const router = useRouter();
  const form = useZodForm<RequisitionFields>(requisitionFields, {
    kind: editing?.kind ?? "goods",
    title: editing?.title ?? "",
    justification: editing?.justification ?? "",
    neededBy: editing?.neededBy ?? "",
    items: editing?.items.length ? editing.items : [blank()],
    urgent: editing?.urgent ?? false,
    urgentBasis: editing?.urgentBasis ?? "",
    urgentImpact: editing?.urgentImpact ?? "",
  });
  const { control, setValue, getValues } = form;
  const { fields, append, remove } = useFieldArray({ control, name: "items" });
  const kind = useWatch({ control, name: "kind" });
  const urgent = useWatch({ control, name: "urgent" });
  const items = (useWatch({ control, name: "items" }) ?? []) as ItemDraft[];
  const itemsError = useFieldError("items", control);
  const [toast, setToast] = useState<string | null>(null);
  const [busy, start] = useTransition();

  // Once saved (even if a later step failed: "Saved, but…"), saving again
  // changes that request instead of making a second one.
  const [savedId, setSavedId] = useState<string | null>(editing?.id ?? null);
  const save = (send: boolean) =>
    form.handleSubmit(
      (v) =>
        start(async () => {
          const r = await saveRequisition({ id: savedId, ...v, send });
          if (r.id) setSavedId(r.id);
          if (r.error) setToast(r.error);
          else if (r.id) router.replace(`/mobile/purchases/${r.id}?done=${encodeURIComponent(r.success ?? "")}`);
        }),
      () => setToast("Check the boxes marked in red."),
    )();

  /** Switching goods ↔ service changes what the items are; keep what was typed. */
  function switchKind(k: RequestKind) {
    setValue("kind", k);
    setValue(
      "items",
      getValues("items").map((it) => ({ ...blank(k), description: it.description, specs: it.specs, quantity: it.quantity, estUnitCost: it.estUnitCost })),
    );
  }

  return (
    <FormProvider {...form}>
      <ScreenHeader kicker={editing ? editing.code : "New"} title={editing ? "Change the request" : "Purchase request"} backHref={editing ? `/mobile/purchases/${editing.id}` : "/mobile/purchases"} />
      <main className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4 [&>*]:shrink-0">
        {editing?.returned ? (
          <Card className="border-warning-tint bg-warning-tint">
            <p className="m-0 text-[15px] text-warning-ink">It was sent back. Make the changes asked for, then send it again.</p>
          </Card>
        ) : null}
        <SegmentedControl
          label="What is it for?"
          value={kind}
          onChange={(k) => switchKind(k as RequestKind)}
          options={[
            { value: "goods", label: "Goods" },
            { value: "service", label: "A service" },
          ]}
        />
        <PhoneText name="title" label={kind === "service" ? "What work is needed?" : "What is it for?"} required maxLength={160} placeholder="e.g. Two multimeters for the lab" />
        <PhoneTextArea name="justification" label="Why is it needed?" rows={3} maxLength={2000} hint="Optional. Helps the approvers decide." />
        <PhoneDate name="neededBy" label="Needed by" optional hint="Optional." />

        <Card className="gap-3">
          <SettingRow icon={Zap} title="Urgent" description="Still goes to the HOD first; then the Procurement Manager picks the vendor, without a quotation round.">
            <Toggle label="Urgent" checked={urgent} onChange={(on) => setValue("urgent", on, { shouldDirty: true })} />
          </SettingRow>
          {urgent ? (
            <>
              <PhoneSelect
                name="urgentBasis"
                label="Why is it urgent?"
                required
                placeholder="Choose"
                options={(Object.keys(URGENT_BASIS_LABEL) as UrgentBasis[]).map((b) => ({ value: b, label: URGENT_BASIS_LABEL[b] }))}
              />
              <PhoneTextArea name="urgentImpact" label="What happens if it isn't bought now?" required rows={2} maxLength={1000} />
            </>
          ) : null}
        </Card>

        <div className="flex flex-col gap-3">
          <span className="text-[15px] font-semibold">Items</span>
          {itemsError ? <p className="m-0 text-[15px] font-medium text-danger">{itemsError}</p> : null}
          {fields.map((row, i) => {
            const it = items[i] ?? row;
            return (
              <Card key={row.id} className="gap-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-text-2">Item {i + 1}</span>
                  {fields.length > 1 ? (
                    <TextButton onClick={() => remove(i)}>
                      <Trash2 className="h-4 w-4" aria-hidden /> Remove
                    </TextButton>
                  ) : null}
                </div>
                {kind === "goods" ? (
                  <SegmentedControl
                    label={`Item ${i + 1}: asset or consumable`}
                    value={it.itemType ?? "consumable"}
                    onChange={(t) => setValue(`items.${i}.itemType`, t as ItemType, { shouldDirty: true, shouldValidate: form.formState.isSubmitted })}
                    options={[
                      { value: "asset", label: "Asset" },
                      { value: "consumable", label: "Consumable" },
                    ]}
                  />
                ) : null}
                {kind === "goods" ? <p className="m-0 -mt-1 text-sm text-text-2">{ITEM_TYPE_HINT[it.itemType ?? "consumable"]}</p> : null}
                <PhoneText name={`items.${i}.description`} label={kind === "service" ? "What needs doing" : "What is needed"} required maxLength={300} />
                <PhoneText
                  name={`items.${i}.specs`}
                  label={kind === "service" ? "Details" : "Make, model or size"}
                  maxLength={1000}
                  hint={kind === "service" ? "Optional. For example: Seminar hall, both walls." : "Optional."}
                />
                <div className="grid grid-cols-2 gap-3">
                  <PhoneText name={`items.${i}.quantity`} label="How many" inputMode={it.itemType === "asset" ? "numeric" : "decimal"} />
                  <PhoneText name={`items.${i}.unit`} label="Unit" maxLength={20} />
                </div>
                <PhoneText name={`items.${i}.estUnitCost`} label={`Cost each (${currency})`} inputMode="decimal" hint="Your best guess. Leave blank if you don't know." />
              </Card>
            );
          })}
          {fields.length < 50 ? (
            <Button variant="secondary" icon={Plus} onClick={() => append(blank(kind))}>
              Add another item
            </Button>
          ) : null}
        </div>
      </main>

      <StickyActionBar>
        <p className="m-0 text-[15px] text-text-2">
          Estimate: <span className="font-semibold text-text tabular-nums">{currency} {amount(itemsTotal(items))}</span>
        </p>
        <div className="grid grid-cols-2 gap-2">
          <Button variant="secondary" loading={busy} onClick={() => save(false)}>
            Save draft
          </Button>
          <Button icon={Send} loading={busy} onClick={() => save(true)}>
            Send for approval
          </Button>
        </div>
      </StickyActionBar>

      {toast ? (
        <div className="pointer-events-none absolute inset-x-3 bottom-[calc(140px+env(safe-area-inset-bottom))] z-40">
          <div className="pointer-events-auto">
            <Toast tone="error" onDismiss={() => setToast(null)}>
              {toast}
            </Toast>
          </div>
        </div>
      ) : null}
    </FormProvider>
  );
}
