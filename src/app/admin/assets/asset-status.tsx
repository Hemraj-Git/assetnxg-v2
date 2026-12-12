"use client";

import { useTransition } from "react";
import { FormProvider, useWatch } from "react-hook-form";
import { Ban, CircleCheck, Wrench, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { FormRootError, FormSelect, FormText } from "@/components/form/fields";
import { useZodForm } from "@/components/form/use-zod-form";
import { StatusChip, type ChipTone } from "@/components/ui/status-chip";
import { ASSET_STATUSES, ASSET_STATUS_LABEL, type AssetStatus } from "@/lib/assets";
import type { ActionState } from "@/lib/form-actions";
import { assetStatusSchema, type AssetStatusValues } from "@/lib/schemas/asset";
import { setAssetStatus } from "./actions";

const STYLE: Record<AssetStatus, { tone: ChipTone; icon: LucideIcon }> = {
  operational: { tone: "success", icon: CircleCheck },
  under_maintenance: { tone: "warning", icon: Wrench },
  retired: { tone: "neutral", icon: Ban },
};

export function AssetStatusChip({ status, className }: { status: AssetStatus; className?: string }) {
  const s = STYLE[status];
  return (
    <StatusChip tone={s.tone} icon={s.icon} className={className}>
      {ASSET_STATUS_LABEL[status]}
    </StatusChip>
  );
}

/** Change the status of one or many assets; retiring asks why. */
export function StatusDialog({
  ids,
  current,
  onClose,
  onDone,
}: {
  ids: string[];
  current?: AssetStatus;
  onClose: () => void;
  onDone: (result: ActionState) => void;
}) {
  const form = useZodForm<AssetStatusValues>(assetStatusSchema, {
    status: current && current !== "operational" ? "operational" : "under_maintenance",
    reason: "",
  });
  const status = useWatch({ control: form.control, name: "status" });
  const [pending, startTransition] = useTransition();
  const many = ids.length > 1;
  const submit = form.handleSubmit((v) =>
    startTransition(async () => {
      const result = await setAssetStatus(ids, v.status, v.reason);
      if (result.error) form.setError("root.server", { message: result.error });
      else onDone(result);
    }),
  );

  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent size="sm">
        <FormProvider {...form}>
          <form className="contents" noValidate onSubmit={submit}>
            <DialogHeader>
              <DialogTitle className="text-card-title">{many ? `Change status of ${ids.length} assets` : "Change status"}</DialogTitle>
              <DialogDescription>Work orders will also set this when jobs start and finish (they never change Retired assets).</DialogDescription>
            </DialogHeader>
            <div className="flex flex-col gap-4">
              <FormSelect label="New status" name="status" options={ASSET_STATUSES.map((s) => ({ value: s, label: ASSET_STATUS_LABEL[s] }))} />
              {status === "retired" && (
                <FormText
                  label="Why is it being retired?"
                  name="reason"
                  maxLength={200}
                  placeholder="e.g. Beyond economical repair"
                  help="Retired assets stay in reports with their history. The retirement date is today."
                />
              )}
              <FormRootError />
            </div>
            <DialogFooter>
              <Button type="button" variant="secondary" disabled={pending} onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" loading={pending} variant={status === "retired" ? "destructive" : "default"}>
                {status === "retired" ? (many ? `Retire ${ids.length} assets` : "Retire asset") : "Change status"}
              </Button>
            </DialogFooter>
          </form>
        </FormProvider>
      </DialogContent>
    </Dialog>
  );
}
