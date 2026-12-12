"use client";

import { useMoney } from "@/components/org-format";
import { useMemo, useState, useTransition } from "react";
import { FormProvider, useWatch } from "react-hook-form";
import { FormDate, FormRootError, FormSelect, FormText, FormTextarea, useFieldError } from "@/components/form/fields";
import { useZodForm } from "@/components/form/use-zod-form";
import { editRepairSchema, returnRepairSchema, sendRepairSchema, type EditRepairValues, type ReturnRepairValues, type SendRepairValues } from "@/lib/schemas/repair";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { inputClass } from "@/components/ui/field";
import { addDays, formatDate } from "@/lib/dates";
import { OUTCOME_LABEL, SCOPE_LABEL, SENT_BY_LABEL, repairWhat, type RepairScope } from "@/lib/outside-repairs";
import { WORK_KIND_LABEL, displayCode } from "@/lib/work-orders";
import { cn } from "cn";
import { recordReturn, sendForRepair, updateRepair } from "./actions";
import type { RepairRow, SendableJob, Vendor } from "./data";

type Done = (message: string) => void;

const jobLabel = (j: SendableJob) =>
  [displayCode(j.code), j.assetCode ? `${j.assetCode} ${j.assetName ?? ""}`.trim() : null, j.title].filter(Boolean).join(" · ");

/** Send a part or the whole asset to a vendor's workshop. `job` fixed when
 *  opened from a work order; otherwise chosen from the open jobs. */
export function SendRepairDialog({
  job,
  jobs,
  vendors,
  today,
  onClose,
  onDone,
}: {
  job: SendableJob | null;
  jobs?: SendableJob[];
  vendors: Vendor[];
  today: string;
  onClose: () => void;
  onDone: Done;
}) {
  const { symbol } = useMoney();
  const form = useZodForm<SendRepairValues>(sendRepairSchema, {
    workOrderId: job?.id ?? "",
    scope: "component",
    componentName: "",
    fault: "",
    vendorId: "",
    sentBy: "technician",
    sentOn: formatDate(today),
    expectedBackOn: formatDate(addDays(today, 7)),
    dispatchRef: "",
    vendorRef: "",
    estimatedCost: "",
  });
  const scope = useWatch({ control: form.control, name: "scope" }) as RepairScope;
  const jobId = useWatch({ control: form.control, name: "workOrderId" });
  const jobError = useFieldError("workOrderId", form.control);
  // The job search only narrows the list; it isn't saved.
  const [jobQ, setJobQ] = useState("");
  const [pending, start] = useTransition();
  const submit = form.handleSubmit((v) =>
    start(async () => {
      const result = await sendForRepair(v);
      if (result.error) form.setError("root.server", { message: result.error });
      else onDone(result.success ?? "Recorded.");
    }),
  );

  const listed = useMemo(() => {
    const needle = jobQ.trim().toLowerCase();
    return (jobs ?? []).filter((j) => !needle || jobLabel(j).toLowerCase().includes(needle)).slice(0, 200);
  }, [jobs, jobQ]);
  const chosen = job ?? jobs?.find((j) => j.id === jobId) ?? null;

  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent size="md">
        <FormProvider {...form}>
          <form onSubmit={submit} noValidate className="contents">
            <DialogHeader>
              <DialogTitle className="text-card-title">Send outside for repair{job ? ` · ${displayCode(job.code)}` : ""}</DialogTitle>
              <DialogDescription>The job stays open, and can&apos;t be completed, until you record the return. Other Admins are told.</DialogDescription>
            </DialogHeader>
            <div className="flex flex-col gap-4">
              {!job && (
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="workOrderId" className="text-[13px] leading-[18px] font-medium">
                    From job
                  </label>
                  <div className="flex flex-wrap gap-2">
                    <input aria-label="Search jobs" value={jobQ} onChange={(e) => setJobQ(e.target.value)} placeholder="Search number, asset or job" className={cn(inputClass, "h-9 max-w-56")} />
                    <select id="workOrderId" aria-invalid={jobError ? true : undefined} className={cn(inputClass, "min-w-0 flex-1 cursor-pointer pr-8")} {...form.register("workOrderId")}>
                      <option value="">Choose…</option>
                      {listed.map((j) => (
                        <option key={j.id} value={j.id}>
                          {WORK_KIND_LABEL[j.kind]} · {jobLabel(j)}
                        </option>
                      ))}
                    </select>
                  </div>
                  {jobError ? (
                    <p className="text-xs leading-4 font-medium text-danger dark:text-danger-ink">{jobError}</p>
                  ) : (
                    <p className="text-xs leading-4 text-text-3">Open preventive and corrective jobs. Raise a corrective job first if there isn&apos;t one.</p>
                  )}
                </div>
              )}
              {chosen && !chosen.assetCode && <p className="text-xs leading-4 text-text-3">This job isn&apos;t about one asset; name what was sent below.</p>}
              <fieldset className="flex flex-col gap-1.5">
                <legend className="mb-1.5 text-[13px] leading-[18px] font-medium">What was sent</legend>
                <div className="flex flex-wrap gap-2">
                  {(["component", "complete_asset"] as const).map((sc) => (
                    <label
                      key={sc}
                      className="flex cursor-pointer items-center gap-2 rounded-sm border border-border px-3 py-2 text-[13.5px] has-checked:border-primary has-checked:bg-primary-weak"
                    >
                      <input type="radio" value={sc} className="accent-(--color-primary)" {...form.register("scope")} />
                      {SCOPE_LABEL[sc]}
                    </label>
                  ))}
                </div>
              </fieldset>
              {scope === "component" && <FormText label="Part" name="componentName" maxLength={120} placeholder="e.g. Compressor, PCB, motor" />}
              <FormTextarea label="Fault" name="fault" optional maxLength={1000} />
              <div className="grid gap-4 sm:grid-cols-2">
                <FormSelect
                  label="Vendor"
                  name="vendorId"
                  help={vendors.length === 0 ? "Add the vendor in Vendors first." : undefined}
                  options={[{ value: "", label: "Choose…" }, ...vendors.map((v) => ({ value: v.id, label: v.name }))]}
                />
                <FormSelect label="How it went" name="sentBy" options={(["technician", "vendor"] as const).map((x) => ({ value: x, label: SENT_BY_LABEL[x] }))} />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <FormDate label="Sent on" name="sentOn" />
                <FormDate label="Expected back" name="expectedBackOn" />
              </div>
              <div className="grid gap-4 sm:grid-cols-3">
                <FormText label="Gate pass / challan no." name="dispatchRef" optional maxLength={60} />
                <FormText label="Vendor's job no." name="vendorRef" optional maxLength={60} />
                <FormText label="Estimated cost" name="estimatedCost" optional inputMode="decimal" suffix={symbol} />
              </div>
              <FormRootError />
            </div>
            <DialogFooter>
              <Button type="button" variant="secondary" disabled={pending} onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" loading={pending} disabled={vendors.length === 0}>
                Record send-out
              </Button>
            </DialogFooter>
          </form>
        </FormProvider>
      </DialogContent>
    </Dialog>
  );
}

/** While it's out: a new expected date (clears the overdue alert so a new
 *  one can come), the reference numbers, the estimate. */
export function EditRepairDialog({ repair, onClose, onDone }: { repair: RepairRow; onClose: () => void; onDone: Done }) {
  const { symbol } = useMoney();
  const form = useZodForm<EditRepairValues>(editRepairSchema, {
    expectedBackOn: formatDate(repair.expectedBackOn),
    dispatchRef: repair.dispatchRef ?? "",
    vendorRef: repair.vendorRef ?? "",
    estimatedCost: repair.estimatedCost != null ? String(repair.estimatedCost) : "",
  });
  const [pending, start] = useTransition();
  const submit = form.handleSubmit((v) =>
    start(async () => {
      const result = await updateRepair(repair.id, v);
      if (result.error) form.setError("root.server", { message: result.error });
      else onDone(result.success ?? "Saved.");
    }),
  );
  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent size="sm">
        <FormProvider {...form}>
          <form onSubmit={submit} noValidate className="contents">
            <DialogHeader>
              <DialogTitle className="text-card-title">Edit {repair.code}</DialogTitle>
              <DialogDescription>
                {repairWhat(repair)} at {repair.vendorName}, sent {formatDate(repair.sentOn)}.
              </DialogDescription>
            </DialogHeader>
            <div className="flex flex-col gap-4">
              <FormDate label="Expected back" name="expectedBackOn" help="A new date means Admins are told again if that one passes too." />
              <FormText label="Gate pass / challan no." name="dispatchRef" optional maxLength={60} />
              <FormText label="Vendor's job no." name="vendorRef" optional maxLength={60} />
              <FormText label="Estimated cost" name="estimatedCost" optional inputMode="decimal" suffix={symbol} />
              <FormRootError />
            </div>
            <DialogFooter>
              <Button type="button" variant="secondary" disabled={pending} onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" loading={pending}>
                Save
              </Button>
            </DialogFooter>
          </form>
        </FormProvider>
      </DialogContent>
    </Dialog>
  );
}

export function ReturnDialog({ repair, today, onClose, onDone }: { repair: RepairRow; today: string; onClose: () => void; onDone: Done }) {
  const { symbol } = useMoney();
  const form = useZodForm<ReturnRepairValues>(returnRepairSchema, {
    returnedOn: formatDate(today),
    outcome: "",
    actualCost: "",
    vendorRef: repair.vendorRef ?? "",
    returnRemarks: "",
  });
  const outcome = useWatch({ control: form.control, name: "outcome" });
  const [pending, start] = useTransition();
  const submit = form.handleSubmit((v) =>
    start(async () => {
      const result = await recordReturn(repair.id, v);
      if (result.error) form.setError("root.server", { message: result.error });
      else onDone(result.success ?? "Recorded.");
    }),
  );
  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent size="sm">
        <FormProvider {...form}>
          <form onSubmit={submit} noValidate className="contents">
            <DialogHeader>
              <DialogTitle className="text-card-title">Record return · {repair.code}</DialogTitle>
              <DialogDescription>
                {repairWhat(repair)} from {repair.vendorName}. Once recorded it can&apos;t be changed.
              </DialogDescription>
            </DialogHeader>
            <div className="flex flex-col gap-4">
              <FormDate label="Came back on" name="returnedOn" />
              <FormSelect
                label="Outcome"
                name="outcome"
                options={[{ value: "", label: "Choose…" }, ...(["repaired", "replaced", "not_repairable"] as const).map((o) => ({ value: o, label: OUTCOME_LABEL[o] }))]}
              />
              <div className="grid gap-4 sm:grid-cols-2">
                <FormText
                  label="Actual cost"
                  name="actualCost"
                  optional
                  inputMode="decimal"
                  suffix={symbol}
                  placeholder={repair.estimatedCost !== null ? String(repair.estimatedCost) : undefined}
                />
                <FormText label="Vendor's job no." name="vendorRef" optional maxLength={60} />
              </div>
              <FormTextarea
                label="Remarks"
                name="returnRemarks"
                optional
                maxLength={1000}
                help={outcome === "not_repairable" ? "Say what happens next; the job decides whether the asset is retired." : undefined}
              />
              <FormRootError />
            </div>
            <DialogFooter>
              <Button type="button" variant="secondary" disabled={pending} onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" loading={pending} disabled={!outcome}>
                Record return
              </Button>
            </DialogFooter>
          </form>
        </FormProvider>
      </DialogContent>
    </Dialog>
  );
}
