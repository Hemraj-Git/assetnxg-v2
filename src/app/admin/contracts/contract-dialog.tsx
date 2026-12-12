"use client";

import { useMoney } from "@/components/org-format";
import { useTransition } from "react";
import { Controller, FormProvider, useWatch } from "react-hook-form";
import { FormDate, FormRootError, FormSelect, FormText, FormTextarea, useFieldError } from "@/components/form/fields";
import { useZodForm } from "@/components/form/use-zod-form";
import { contractSchema, type ContractValues } from "@/lib/schemas/contract";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { CONTRACT_KINDS, KIND_LABEL, needsVendor, type ContractKind } from "@/lib/contracts";
import { addDays, daysBetween, formatDate } from "@/lib/dates";
import { saveContract } from "./actions";
import { AssetPicker } from "./asset-picker";
import type { ContractRow } from "./contracts-table";
import type { AssetOption, VendorOption } from "./data";

export type ContractRefs = {
  assets: AssetOption[];
  vendors: VendorOption[];
  categories: { id: string; name: string }[];
  buildings: { id: string; name: string }[];
};

export type ContractDialogMode =
  | { mode: "new"; assetIds?: string[]; kind?: ContractKind }
  | { mode: "edit"; contract: ContractRow }
  | { mode: "renew"; contract: ContractRow };

/** Add, edit or renew a warranty / AMC contract and choose the assets it
 *  covers (one or many). */
export function ContractDialog({
  dialog,
  refs,
  onClose,
  onDone,
}: {
  dialog: ContractDialogMode;
  refs: ContractRefs;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const { symbol } = useMoney();
  const base = dialog.mode === "new" ? null : dialog.contract;
  const renewing = dialog.mode === "renew";

  // A renewal starts the day after the old one ends and runs as long.
  const startDefault = base ? (renewing ? addDays(base.endsOn, 1) : base.startsOn) : "";
  const endDefault = base
    ? renewing
      ? addDays(addDays(base.endsOn, 1), daysBetween(base.startsOn, base.endsOn))
      : base.endsOn
    : "";

  const form = useZodForm<ContractValues>(contractSchema, {
    kind: base?.kind ?? (dialog.mode === "new" ? (dialog.kind ?? "amc") : "amc"),
    vendorId: base?.vendorId ?? "",
    startsOn: formatDate(startDefault),
    endsOn: formatDate(endDefault),
    contractNo: renewing ? "" : (base?.contractNo ?? ""),
    cost: base?.cost != null ? String(base.cost) : "",
    coverage: base?.coverage ?? "",
    assetIds: base ? base.assetIds : dialog.mode === "new" ? (dialog.assetIds ?? []) : [],
  });
  const kind = useWatch({ control: form.control, name: "kind" });
  const [pending, start] = useTransition();
  const submit = form.handleSubmit((v) =>
    start(async () => {
      const result = await saveContract(dialog.mode === "edit" ? dialog.contract.id : null, renewing ? base!.id : null, v);
      if (result.error) form.setError("root.server", { message: result.error });
      else onDone(result.success ?? "Saved.");
    }),
  );
  const assetsError = useFieldError("assetIds", form.control);

  const title = dialog.mode === "edit" ? `Edit ${dialog.contract.code}` : renewing ? `Renew ${base!.code}` : "Add warranty or AMC";

  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent size="lg">
        <FormProvider {...form}>
          <form onSubmit={submit} noValidate className="contents">
            <DialogHeader>
              <DialogTitle className="text-card-title">{title}</DialogTitle>
              <DialogDescription>
                {renewing
                  ? `A new contract for the next period, carrying the vendor and assets forward. ${base!.code} stays on record as renewed.`
                  : "One contract can cover one asset or many. The number (CON-…) is given when you save."}
              </DialogDescription>
            </DialogHeader>

            <div className="flex flex-col gap-5">
              <div className="grid gap-4 sm:grid-cols-2">
                <FormSelect label="Kind" name="kind" options={CONTRACT_KINDS.map((k) => ({ value: k, label: KIND_LABEL[k] }))} disabled={renewing} />
                <FormSelect
                  label={needsVendor(kind) ? "Vendor" : "Vendor (if not the maker)"}
                  name="vendorId"
                  optional={!needsVendor(kind)}
                  options={[
                    { value: "", label: needsVendor(kind) ? "Choose…" : "The maker / not recorded" },
                    ...refs.vendors.map((v) => ({ value: v.id, label: `${v.name} · ${v.code}` })),
                  ]}
                />
              </div>
              <div className="grid gap-4 sm:grid-cols-3">
                <FormDate label="Starts" name="startsOn" />
                <FormDate label="Ends" name="endsOn" />
                <FormText label="Contract no." name="contractNo" optional maxLength={60} />
              </div>
              <FormText label="Cost" name="cost" optional inputMode="decimal" suffix={symbol} className="sm:max-w-[260px]" />
              {/* Owner, 10-12-2026: no "Visits a year"; what it covers can be long. */}
              <FormTextarea
                label="What it covers"
                name="coverage"
                optional
                rows={3}
                maxLength={500}
                placeholder={needsVendor(kind) ? "e.g. Parts and labour, 4 service visits, 24-hour breakdown call" : "e.g. Compressor 5 years, other parts 1 year"}
              />

              <Controller
                control={form.control}
                name="assetIds"
                render={({ field }) => (
                  <AssetPicker refs={refs} selected={new Set(field.value)} onChange={(next) => field.onChange([...next])} legend="Assets covered" />
                )}
              />
              {assetsError && <p className="-mt-3 text-xs font-medium text-danger">{assetsError}</p>}

              <FormRootError />
            </div>

            <DialogFooter>
              <Button type="button" variant="secondary" disabled={pending} onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" loading={pending}>
                {dialog.mode === "edit" ? "Save" : renewing ? "Save renewal" : "Save contract"}
              </Button>
            </DialogFooter>
          </form>
        </FormProvider>
      </DialogContent>
    </Dialog>
  );
}
