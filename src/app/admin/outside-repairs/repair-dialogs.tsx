"use client";

import { useActionState, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { FormMessage, SelectField, TextField, inputClass } from "@/components/ui/field";
import { addDays, formatDate } from "@/lib/dates";
import { initialActionState, type ActionState } from "@/lib/form-actions";
import { currencySymbol } from "@/lib/money";
import { OUTCOME_LABEL, SCOPE_LABEL, SENT_BY_LABEL, repairWhat, type RepairOutcome, type RepairScope } from "@/lib/outside-repairs";
import { WORK_KIND_LABEL, displayCode } from "@/lib/work-orders";
import { cn } from "cn";
import { recordReturn, sendForRepair, updateRepair } from "./actions";
import type { RepairRow, SendableJob, Vendor } from "./data";

type Done = (message: string) => void;

function Notes({ name, label, optional = true, maxLength, help, defaultValue }: { name: string; label: string; optional?: boolean; maxLength: number; help?: string; defaultValue?: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={name} className="flex items-baseline gap-1.5 text-[13px] leading-[18px] font-medium">
        {label} {optional && <span className="text-xs font-normal text-text-3">(optional)</span>}
      </label>
      <textarea id={name} name={name} rows={3} maxLength={maxLength} defaultValue={defaultValue} className={cn(inputClass, "h-auto min-h-20 py-2")} />
      {help && <p className="text-xs leading-4 text-text-3">{help}</p>}
    </div>
  );
}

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
  const [scope, setScope] = useState<RepairScope>("component");
  const [jobId, setJobId] = useState(job?.id ?? "");
  const [jobQ, setJobQ] = useState("");
  const [state, action, pending] = useActionState(async (prev: ActionState, fd: FormData) => {
    const result = await sendForRepair(prev, fd);
    if (result.success) onDone(result.success);
    return result;
  }, initialActionState);
  const listed = useMemo(() => {
    const needle = jobQ.trim().toLowerCase();
    return (jobs ?? []).filter((j) => !needle || jobLabel(j).toLowerCase().includes(needle)).slice(0, 200);
  }, [jobs, jobQ]);
  const chosen = job ?? jobs?.find((j) => j.id === jobId) ?? null;

  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent size="md">
        <form action={action} noValidate className="contents">
          <DialogHeader>
            <DialogTitle className="text-card-title">Send outside for repair{job ? ` · ${displayCode(job.code)}` : ""}</DialogTitle>
            <DialogDescription>
              The job stays open, and can&apos;t be completed, until you record the return. Other Admins are told.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-4">
            {job ? (
              <input type="hidden" name="work_order_id" value={job.id} />
            ) : (
              <div className="flex flex-col gap-1.5">
                <label htmlFor="work_order_id" className="text-[13px] leading-[18px] font-medium">
                  From job
                </label>
                <div className="flex flex-wrap gap-2">
                  <input aria-label="Search jobs" value={jobQ} onChange={(e) => setJobQ(e.target.value)} placeholder="Search number, asset or job" className={cn(inputClass, "h-9 max-w-56")} />
                  <select id="work_order_id" name="work_order_id" value={jobId} onChange={(e) => setJobId(e.target.value)} className={cn(inputClass, "min-w-0 flex-1 cursor-pointer pr-8")}>
                    <option value="">Choose…</option>
                    {listed.map((j) => (
                      <option key={j.id} value={j.id}>
                        {WORK_KIND_LABEL[j.kind]} · {jobLabel(j)}
                      </option>
                    ))}
                  </select>
                </div>
                <p className="text-xs leading-4 text-text-3">Open preventive and corrective jobs. Raise a corrective job first if there isn&apos;t one.</p>
              </div>
            )}
            {chosen && !chosen.assetCode && (
              <p className="text-xs leading-4 text-text-3">This job isn&apos;t about one asset; name what was sent below.</p>
            )}
            <fieldset className="flex flex-col gap-1.5">
              <legend className="mb-1.5 text-[13px] leading-[18px] font-medium">What was sent</legend>
              <div className="flex flex-wrap gap-2">
                {(["component", "complete_asset"] as const).map((s) => (
                  <label
                    key={s}
                    className="flex cursor-pointer items-center gap-2 rounded-sm border border-border px-3 py-2 text-[13.5px] has-checked:border-primary has-checked:bg-primary-weak"
                  >
                    <input type="radio" name="scope" value={s} checked={scope === s} onChange={() => setScope(s)} className="accent-(--color-primary)" />
                    {SCOPE_LABEL[s]}
                  </label>
                ))}
              </div>
            </fieldset>
            {scope === "component" && <TextField label="Part" name="component_name" maxLength={120} placeholder="e.g. Compressor, PCB, motor" />}
            <Notes name="fault" label="Fault" maxLength={1000} />
            <div className="grid gap-4 sm:grid-cols-2">
              <SelectField
                label="Vendor"
                name="vendor_id"
                defaultValue=""
                help={vendors.length === 0 ? "Add the vendor in Vendors first." : undefined}
                options={[{ value: "", label: "Choose…" }, ...vendors.map((v) => ({ value: v.id, label: v.name }))]}
              />
              <SelectField
                label="How it went"
                name="sent_by"
                defaultValue="technician"
                options={(["technician", "vendor"] as const).map((s) => ({ value: s, label: SENT_BY_LABEL[s] }))}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField label="Sent on" name="sent_on" placeholder="DD-MM-YYYY" inputMode="numeric" defaultValue={formatDate(today)} />
              <TextField label="Expected back" name="expected_back_on" placeholder="DD-MM-YYYY" inputMode="numeric" defaultValue={formatDate(addDays(today, 7))} />
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <TextField label="Gate pass / challan no." name="dispatch_ref" optional maxLength={60} />
              <TextField label="Vendor's job no." name="vendor_ref" optional maxLength={60} />
              <TextField label="Estimated cost" name="estimated_cost" optional inputMode="decimal" suffix={currencySymbol()} />
            </div>
            {state.error && <FormMessage tone="error">{state.error}</FormMessage>}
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
      </DialogContent>
    </Dialog>
  );
}

/** While it's out: a new expected date (clears the overdue alert so a new
 *  one can come), the reference numbers, the estimate. */
export function EditRepairDialog({ repair, onClose, onDone }: { repair: RepairRow; onClose: () => void; onDone: Done }) {
  const [state, action, pending] = useActionState(async (prev: ActionState, fd: FormData) => {
    const result = await updateRepair(repair.id, prev, fd);
    if (result.success) onDone(result.success);
    return result;
  }, initialActionState);
  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent size="sm">
        <form action={action} noValidate className="contents">
          <DialogHeader>
            <DialogTitle className="text-card-title">Edit {repair.code}</DialogTitle>
            <DialogDescription>
              {repairWhat(repair)} at {repair.vendorName}, sent {formatDate(repair.sentOn)}.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-4">
            <TextField
              label="Expected back"
              name="expected_back_on"
              placeholder="DD-MM-YYYY"
              inputMode="numeric"
              defaultValue={formatDate(repair.expectedBackOn)}
              help="A new date means Admins are told again if that one passes too."
            />
            <TextField label="Gate pass / challan no." name="dispatch_ref" optional maxLength={60} defaultValue={repair.dispatchRef ?? ""} />
            <TextField label="Vendor's job no." name="vendor_ref" optional maxLength={60} defaultValue={repair.vendorRef ?? ""} />
            <TextField label="Estimated cost" name="estimated_cost" optional inputMode="decimal" suffix={currencySymbol()} defaultValue={repair.estimatedCost ?? ""} />
            {state.error && <FormMessage tone="error">{state.error}</FormMessage>}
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
      </DialogContent>
    </Dialog>
  );
}

export function ReturnDialog({ repair, today, onClose, onDone }: { repair: RepairRow; today: string; onClose: () => void; onDone: Done }) {
  const [outcome, setOutcome] = useState<RepairOutcome | "">("");
  const [state, action, pending] = useActionState(async (prev: ActionState, fd: FormData) => {
    const result = await recordReturn(repair.id, prev, fd);
    if (result.success) onDone(result.success);
    return result;
  }, initialActionState);
  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent size="sm">
        <form action={action} noValidate className="contents">
          <DialogHeader>
            <DialogTitle className="text-card-title">Record return · {repair.code}</DialogTitle>
            <DialogDescription>
              {repairWhat(repair)} from {repair.vendorName}. Once recorded it can&apos;t be changed.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-4">
            <TextField label="Came back on" name="returned_on" placeholder="DD-MM-YYYY" inputMode="numeric" defaultValue={formatDate(today)} />
            <SelectField
              label="Outcome"
              name="outcome"
              value={outcome}
              onChange={(e) => setOutcome(e.target.value as RepairOutcome | "")}
              options={[{ value: "", label: "Choose…" }, ...(["repaired", "replaced", "not_repairable"] as const).map((o) => ({ value: o, label: OUTCOME_LABEL[o] }))]}
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField
                label="Actual cost"
                name="actual_cost"
                optional
                inputMode="decimal"
                suffix={currencySymbol()}
                placeholder={repair.estimatedCost !== null ? String(repair.estimatedCost) : undefined}
              />
              <TextField label="Vendor's job no." name="vendor_ref" optional maxLength={60} defaultValue={repair.vendorRef ?? ""} />
            </div>
            <Notes
              name="return_remarks"
              label="Remarks"
              maxLength={1000}
              help={outcome === "not_repairable" ? "Say what happens next; the job decides whether the asset is retired." : undefined}
            />
            {state.error && <FormMessage tone="error">{state.error}</FormMessage>}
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
      </DialogContent>
    </Dialog>
  );
}
