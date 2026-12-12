"use client";

import { useMemo, useState, useTransition } from "react";
import { FormProvider, useFormContext, useWatch } from "react-hook-form";
import { FormDate, FormRootError, FormSelect, FormText, FormTextarea, useFieldError } from "@/components/form/fields";
import { ReasonDialog } from "@/components/form/reason-dialog";
import { useZodForm } from "@/components/form/use-zod-form";
import { assignSchema, createWorkSchema, editWorkSchema, resolveSchema, type AssignValues, type CreateWorkValues, type EditWorkValues, type ResolveValues } from "@/lib/schemas/work";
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
import { PRIORITY_LABEL, SLA_PRIORITIES } from "@/lib/categories";
import { formatDate } from "@/lib/dates";
import { REPEAT_LABEL } from "@/lib/templates";
import { WORK_KIND_LABEL, displayCode, partsText, type WorkKind } from "@/lib/work-orders";
import { cn } from "cn";
import { assignWorkOrder, cancelWorkOrder, createWorkOrder, resolveBreakdown, updateWorkOrder } from "./actions";
import type { Assignee, WorkOrderRow, WorkRefs } from "./data";

type Done = (message: string) => void;

const PRIORITY_OPTIONS = SLA_PRIORITIES.map((p) => ({ value: p, label: PRIORITY_LABEL[p] }));

/** Assign-to choices: people who can sign in first; invite-pending shown but
 *  not selectable (03 §6). Inside a form (React Hook Form). */
function AssigneeSelect({ people, name, optional, label = "Assign to" }: { people: Assignee[]; name: string; optional?: boolean; label?: string }) {
  const { register } = useFormContext();
  const error = useFieldError(name);
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={name} className={cn("flex items-baseline gap-1.5 text-[13px] leading-[18px] font-medium", label === "" && "sr-only")}>
        {label || "Assign to"}
        {optional && <span className="text-xs font-normal text-text-3">(optional)</span>}
      </label>
      <select id={name} aria-invalid={error ? true : undefined} className={cn(inputClass, "cursor-pointer pr-8")} {...register(name)}>
        <option value="">{optional ? "No one yet (Pending Assignment)" : "Choose…"}</option>
        {people.map((p) => (
          <option key={p.id} value={p.id} disabled={!p.canSignIn}>
            {p.name}
            {p.canSignIn ? "" : " · invite pending"}
          </option>
        ))}
      </select>
      {error && <p className="text-xs leading-4 font-medium text-danger dark:text-danger-ink">{error}</p>}
    </div>
  );
}

export function CreateWorkDialog({
  kinds,
  initialKind,
  refs,
  people,
  today,
  onClose,
  onDone,
}: {
  kinds: WorkKind[];
  initialKind: WorkKind;
  refs: WorkRefs;
  people: Assignee[];
  today: string;
  onClose: () => void;
  onDone: Done;
}) {
  const form = useZodForm<CreateWorkValues>(createWorkSchema, {
    kind: initialKind,
    title: "",
    priority: "medium",
    dueOn: formatDate(today),
    issueLogged: "",
    instructions: "",
    assetId: "",
    buildingId: "",
    roomId: "",
    assignedTo: "",
    templateId: "",
  });
  const kind = useWatch({ control: form.control, name: "kind" });
  const assetId = useWatch({ control: form.control, name: "assetId" });
  const buildingId = useWatch({ control: form.control, name: "buildingId" });
  const assetError = useFieldError("assetId", form.control);
  // The asset search only narrows the list; it isn't saved.
  const [assetQ, setAssetQ] = useState("");
  const [pending, start] = useTransition();
  const submit = form.handleSubmit((v) =>
    start(async () => {
      const result = await createWorkOrder(v);
      if (result.error) form.setError("root.server", { message: result.error });
      else onDone(result.success ?? "Job created.");
    }),
  );

  const assets = useMemo(() => {
    const needle = assetQ.trim().toLowerCase();
    return refs.assets.filter((a) => !a.retired && (!needle || `${a.code} ${a.name}`.toLowerCase().includes(needle))).slice(0, 200);
  }, [refs.assets, assetQ]);
  const rooms = refs.rooms.filter((r) => r.buildingId === buildingId);

  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent size="lg">
        <FormProvider {...form}>
          <form onSubmit={submit} noValidate className="contents">
            <DialogHeader>
              <DialogTitle className="text-card-title">Create work order</DialogTitle>
              <DialogDescription>It gets its number (WO-…) when someone is assigned.</DialogDescription>
            </DialogHeader>
            <div className="flex flex-col gap-4">
              {kinds.length > 1 && <FormSelect label="Type" name="kind" options={kinds.map((k) => ({ value: k, label: WORK_KIND_LABEL[k] }))} className="sm:max-w-60" />}
              <FormText
                label="Title"
                name="title"
                maxLength={160}
                placeholder={kind === "housekeeping" ? "e.g. Deep clean after event" : kind === "preventive" ? "e.g. Quarterly DG service" : "e.g. AC not cooling"}
              />
              {kind !== "housekeeping" && (
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="assetId" className="text-[13px] leading-[18px] font-medium">
                    Asset <span className="text-xs font-normal text-text-3">(or choose only a room below)</span>
                  </label>
                  <div className="flex flex-wrap gap-2">
                    <input aria-label="Search assets" value={assetQ} onChange={(e) => setAssetQ(e.target.value)} placeholder="Search ID or name" className={cn(inputClass, "h-9 max-w-56")} />
                    <select id="assetId" aria-invalid={assetError ? true : undefined} className={cn(inputClass, "min-w-0 flex-1 cursor-pointer pr-8")} {...form.register("assetId")}>
                      <option value="">No asset</option>
                      {assets.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.code} · {a.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  {assetError && <p className="text-xs leading-4 font-medium text-danger dark:text-danger-ink">{assetError}</p>}
                </div>
              )}
              {(kind === "housekeeping" || !assetId) && (
                <div className="grid gap-4 sm:grid-cols-2">
                  <FormSelect
                    label="Building"
                    name="buildingId"
                    onChange={() => form.setValue("roomId", "")}
                    options={[{ value: "", label: "Choose…" }, ...refs.buildings.map((b) => ({ value: b.id, label: b.name }))]}
                  />
                  <FormSelect
                    label={kind === "housekeeping" ? "Room to clean" : "Room"}
                    name="roomId"
                    disabled={!buildingId}
                    onChange={() => form.clearErrors("assetId")}
                    options={[{ value: "", label: buildingId ? "Choose…" : "Choose a building first" }, ...rooms.map((r) => ({ value: r.id, label: `${r.name} · ${r.code}` }))]}
                  />
                </div>
              )}
              <div className="grid gap-4 sm:grid-cols-3">
                <FormSelect label="Priority" name="priority" options={PRIORITY_OPTIONS} />
                <FormDate label="Due date" name="dueOn" />
                {kind === "preventive" && (
                  <FormSelect
                    label="Checklist"
                    name="templateId"
                    optional
                    options={[{ value: "", label: "None (one-off job)" }, ...refs.templates.map((t) => ({ value: t.id, label: `${t.title} · ${REPEAT_LABEL[t.repeats]}` }))]}
                  />
                )}
              </div>
              <AssigneeSelect people={people} name="assignedTo" optional />
              <FormTextarea
                label={kind === "corrective" ? "What's wrong" : "Scope"}
                name="issueLogged"
                optional
                maxLength={2000}
                placeholder={kind === "corrective" ? "As reported: what happens, since when" : "What the job covers"}
              />
              <FormTextarea label="Instructions to the field" name="instructions" optional maxLength={2000} help="Shown on the assignee's phone." />
              <FormRootError />
            </div>
            <DialogFooter>
              <Button type="button" variant="secondary" disabled={pending} onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" loading={pending}>
                Create job
              </Button>
            </DialogFooter>
          </form>
        </FormProvider>
      </DialogContent>
    </Dialog>
  );
}

export function AssignDialog({ job, people, onClose, onDone }: { job: WorkOrderRow; people: Assignee[]; onClose: () => void; onDone: Done }) {
  const form = useZodForm<AssignValues>(assignSchema, { assignedTo: job.assignedTo ?? "" });
  const userId = useWatch({ control: form.control, name: "assignedTo" });
  const [pending, start] = useTransition();
  const submit = form.handleSubmit((v) =>
    start(async () => {
      const result = await assignWorkOrder(job.id, v.assignedTo);
      if (result.error) form.setError("root.server", { message: result.error });
      else onDone(result.success ?? "Assigned.");
    }),
  );
  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent size="sm">
        <FormProvider {...form}>
          <form onSubmit={submit} noValidate className="contents">
            <DialogHeader>
              <DialogTitle className="text-card-title">
                {job.assignedTo ? "Reassign" : "Assign"} · {displayCode(job.code)}
              </DialogTitle>
              <DialogDescription>
                {job.title}
                {job.code ? "" : ". Assigning gives the job its number."} They are notified.
              </DialogDescription>
            </DialogHeader>
            <div className="flex flex-col gap-3">
              <AssigneeSelect people={people} name="assignedTo" label="" />
              <FormRootError />
            </div>
            <DialogFooter>
              <Button type="button" variant="secondary" disabled={pending} onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" loading={pending} disabled={!userId || userId === job.assignedTo}>
                {job.assignedTo ? "Reassign" : "Assign"}
              </Button>
            </DialogFooter>
          </form>
        </FormProvider>
      </DialogContent>
    </Dialog>
  );
}

export function EditWorkDialog({ job, onClose, onDone }: { job: WorkOrderRow; onClose: () => void; onDone: Done }) {
  const form = useZodForm<EditWorkValues>(editWorkSchema, {
    title: job.title,
    priority: job.priority,
    dueOn: formatDate(job.dueOn),
    issueLogged: job.issueLogged ?? "",
    instructions: job.instructions ?? "",
  });
  const [pending, start] = useTransition();
  const submit = form.handleSubmit((v) =>
    start(async () => {
      const result = await updateWorkOrder(job.id, v);
      if (result.error) form.setError("root.server", { message: result.error });
      else onDone(result.success ?? "Saved.");
    }),
  );
  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent size="md">
        <FormProvider {...form}>
          <form onSubmit={submit} noValidate className="contents">
            <DialogHeader>
              <DialogTitle className="text-card-title">Edit {displayCode(job.code)}</DialogTitle>
              <DialogDescription>The number, type and checklist stay as they are.</DialogDescription>
            </DialogHeader>
            <div className="flex flex-col gap-4">
              <FormText label="Title" name="title" maxLength={160} />
              <div className="grid gap-4 sm:grid-cols-2">
                <FormSelect label="Priority" name="priority" options={PRIORITY_OPTIONS} />
                <FormDate label="Due date" name="dueOn" />
              </div>
              <FormTextarea label={job.kind === "corrective" ? "What's wrong" : "Scope"} name="issueLogged" optional maxLength={2000} />
              <FormTextarea label="Instructions to the field" name="instructions" optional maxLength={2000} />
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

/** Corrective: "Log breakdown resolution" (problem found optional, solution
 *  required, parts used) → Complete and return to service. */
export function ResolveDialog({ job, onClose, onDone }: { job: WorkOrderRow; onClose: () => void; onDone: Done }) {
  const form = useZodForm<ResolveValues>(resolveSchema, {
    diagnosis: job.diagnosis ?? "",
    solution: job.solution ?? "",
    parts: partsText(job.partsUsed).split("; ").filter(Boolean).join("\n"),
  });
  const [pending, start] = useTransition();
  const submit = form.handleSubmit((v) =>
    start(async () => {
      const result = await resolveBreakdown(job.id, v);
      if (result.error) form.setError("root.server", { message: result.error });
      else onDone(result.success ?? "Completed.");
    }),
  );
  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent size="md">
        <FormProvider {...form}>
          <form onSubmit={submit} noValidate className="contents">
            <DialogHeader>
              <DialogTitle className="text-card-title">Log breakdown resolution · {displayCode(job.code)}</DialogTitle>
              <DialogDescription>
                {job.title}
                {job.assetName ? ` · ${job.assetCode} ${job.assetName}` : ""}. Completing returns the asset to service.
              </DialogDescription>
            </DialogHeader>
            <div className="flex flex-col gap-4">
              <FormTextarea label="Problem found" name="diagnosis" optional maxLength={2000} />
              <FormTextarea label="What was done to fix it" name="solution" maxLength={2000} />
              <FormTextarea label="Parts used" name="parts" optional maxLength={4000} placeholder={"One per line, e.g.\nR32 gas × 1\nCapacitor × 2"} />
              <FormRootError />
            </div>
            <DialogFooter>
              <Button type="button" variant="secondary" disabled={pending} onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" loading={pending}>
                Complete and return to service
              </Button>
            </DialogFooter>
          </form>
        </FormProvider>
      </DialogContent>
    </Dialog>
  );
}

export function CancelWorkDialog({ job, onClose, onDone }: { job: WorkOrderRow; onClose: () => void; onDone: Done }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <ReasonDialog
      title={`Cancel ${displayCode(job.code)}?`}
      description={
        <>
          Jobs are never deleted; a cancelled job stays on record with your reason.
          {error && <span className="mt-2 block font-medium text-danger">{error}</span>}
        </>
      }
      label="Why"
      placeholder="e.g. Raised twice"
      required
      requiredMessage="Say why the job is cancelled."
      max={300}
      button="Cancel job"
      backLabel="Keep the job"
      destructive
      pending={pending}
      onClose={onClose}
      onConfirm={(reason) =>
        start(async () => {
          const result = await cancelWorkOrder(job.id, reason);
          if (result.error) setError(result.error);
          else onDone(result.success ?? "Cancelled.");
        })
      }
    />
  );
}
