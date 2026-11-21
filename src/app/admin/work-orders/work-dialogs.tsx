"use client";

import { useActionState, useMemo, useState, useTransition } from "react";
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
import { PRIORITY_LABEL, SLA_PRIORITIES } from "@/lib/categories";
import { formatDate } from "@/lib/dates";
import { initialActionState, type ActionState } from "@/lib/form-actions";
import { REPEAT_LABEL } from "@/lib/templates";
import { WORK_KIND_LABEL, displayCode, partsText, type WorkKind } from "@/lib/work-orders";
import { cn } from "cn";
import { assignWorkOrder, cancelWorkOrder, createWorkOrder, resolveBreakdown, updateWorkOrder } from "./actions";
import type { Assignee, WorkOrderRow, WorkRefs } from "./data";

type Done = (message: string) => void;

const PRIORITY_OPTIONS = SLA_PRIORITIES.map((p) => ({ value: p, label: PRIORITY_LABEL[p] }));

function TextArea({ label, name, defaultValue, optional, placeholder, maxLength, help }: {
  label: string;
  name: string;
  defaultValue?: string;
  optional?: boolean;
  placeholder?: string;
  maxLength: number;
  help?: string;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={name} className="flex items-baseline gap-1.5 text-[13px] leading-[18px] font-medium">
        {label}
        {optional && <span className="text-xs font-normal text-text-3">(optional)</span>}
      </label>
      <textarea
        id={name}
        name={name}
        rows={3}
        maxLength={maxLength}
        defaultValue={defaultValue}
        placeholder={placeholder}
        className={cn(inputClass, "h-auto min-h-20 py-2")}
      />
      {help && <p className="text-xs leading-4 text-text-3">{help}</p>}
    </div>
  );
}

/** Assign-to choices: people who can sign in first; invite-pending shown but
 *  not selectable (03 §6). */
function AssigneeSelect({ people, name, defaultValue, optional }: { people: Assignee[]; name: string; defaultValue?: string; optional?: boolean }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={name} className="flex items-baseline gap-1.5 text-[13px] leading-[18px] font-medium">
        Assign to
        {optional && <span className="text-xs font-normal text-text-3">(optional)</span>}
      </label>
      <select id={name} name={name} defaultValue={defaultValue ?? ""} className={cn(inputClass, "cursor-pointer pr-8")}>
        <option value="">{optional ? "No one yet (Pending Assignment)" : "Choose…"}</option>
        {people.map((p) => (
          <option key={p.id} value={p.id} disabled={!p.canSignIn}>
            {p.name}
            {p.canSignIn ? "" : " · invite pending"}
          </option>
        ))}
      </select>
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
  const [kind, setKind] = useState<WorkKind>(initialKind);
  const [assetQ, setAssetQ] = useState("");
  const [assetId, setAssetId] = useState("");
  const [buildingId, setBuildingId] = useState("");
  const [state, action, pending] = useActionState(async (prev: ActionState, fd: FormData) => {
    const result = await createWorkOrder(kind, prev, fd);
    if (result.success) onDone(result.success);
    return result;
  }, initialActionState);

  const assets = useMemo(() => {
    const needle = assetQ.trim().toLowerCase();
    return refs.assets.filter((a) => !a.retired && (!needle || `${a.code} ${a.name}`.toLowerCase().includes(needle))).slice(0, 200);
  }, [refs.assets, assetQ]);
  const rooms = refs.rooms.filter((r) => r.buildingId === buildingId);

  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent size="lg">
        <form action={action} noValidate className="contents">
          <DialogHeader>
            <DialogTitle className="text-card-title">Create work order</DialogTitle>
            <DialogDescription>It gets its number (WO-…) when someone is assigned.</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-4">
            {kinds.length > 1 && (
              <SelectField
                label="Type"
                name="kind"
                value={kind}
                onChange={(e) => setKind(e.target.value as WorkKind)}
                options={kinds.map((k) => ({ value: k, label: WORK_KIND_LABEL[k] }))}
                className="sm:max-w-60"
              />
            )}
            <TextField
              label="Title"
              name="title"
              maxLength={160}
              placeholder={kind === "housekeeping" ? "e.g. Deep clean after event" : kind === "preventive" ? "e.g. Quarterly DG service" : "e.g. AC not cooling"}
            />
            {kind !== "housekeeping" && (
              <div className="flex flex-col gap-1.5">
                <label htmlFor="asset_id" className="text-[13px] leading-[18px] font-medium">
                  Asset <span className="text-xs font-normal text-text-3">(or choose only a room below)</span>
                </label>
                <div className="flex flex-wrap gap-2">
                  <input
                    aria-label="Search assets"
                    value={assetQ}
                    onChange={(e) => setAssetQ(e.target.value)}
                    placeholder="Search ID or name"
                    className={cn(inputClass, "h-9 max-w-56")}
                  />
                  <select
                    id="asset_id"
                    name="asset_id"
                    value={assetId}
                    onChange={(e) => setAssetId(e.target.value)}
                    className={cn(inputClass, "min-w-0 flex-1 cursor-pointer pr-8")}
                  >
                    <option value="">No asset</option>
                    {assets.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.code} · {a.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}
            {(kind === "housekeeping" || !assetId) && (
              <div className="grid gap-4 sm:grid-cols-2">
                <SelectField
                  label="Building"
                  name="building_id"
                  value={buildingId}
                  onChange={(e) => setBuildingId(e.target.value)}
                  options={[{ value: "", label: "Choose…" }, ...refs.buildings.map((b) => ({ value: b.id, label: b.name }))]}
                />
                <SelectField
                  key={buildingId}
                  label={kind === "housekeeping" ? "Room to clean" : "Room"}
                  name="room_id"
                  disabled={!buildingId}
                  options={[{ value: "", label: buildingId ? "Choose…" : "Choose a building first" }, ...rooms.map((r) => ({ value: r.id, label: `${r.name} · ${r.code}` }))]}
                />
              </div>
            )}
            <div className="grid gap-4 sm:grid-cols-3">
              <SelectField label="Priority" name="priority" defaultValue="medium" options={PRIORITY_OPTIONS} />
              <TextField label="Due date" name="due_on" placeholder="DD-MM-YYYY" inputMode="numeric" defaultValue={formatDate(today)} />
              {kind === "preventive" && (
                <SelectField
                  label="Checklist"
                  name="template_id"
                  optional
                  options={[{ value: "", label: "None (one-off job)" }, ...refs.templates.map((t) => ({ value: t.id, label: `${t.title} · ${REPEAT_LABEL[t.repeats]}` }))]}
                />
              )}
            </div>
            <AssigneeSelect people={people} name="assigned_to" optional />
            <TextArea
              label={kind === "corrective" ? "What's wrong" : "Scope"}
              name="issue_logged"
              optional
              maxLength={2000}
              placeholder={kind === "corrective" ? "As reported: what happens, since when" : "What the job covers"}
            />
            <TextArea label="Instructions to the field" name="instructions" optional maxLength={2000} help="Shown on the assignee's phone." />
            {state.error && <FormMessage tone="error">{state.error}</FormMessage>}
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
      </DialogContent>
    </Dialog>
  );
}

export function AssignDialog({ job, people, onClose, onDone }: { job: WorkOrderRow; people: Assignee[]; onClose: () => void; onDone: Done }) {
  const [userId, setUserId] = useState(job.assignedTo ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle className="text-card-title">{job.assignedTo ? "Reassign" : "Assign"} · {displayCode(job.code)}</DialogTitle>
          <DialogDescription>
            {job.title}
            {job.code ? "" : ". Assigning gives the job its number."} They are notified.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3">
          <label htmlFor="assign-to" className="sr-only">
            Assign to
          </label>
          <select id="assign-to" value={userId} onChange={(e) => setUserId(e.target.value)} className={cn(inputClass, "cursor-pointer pr-8")}>
            <option value="">Choose…</option>
            {people.map((p) => (
              <option key={p.id} value={p.id} disabled={!p.canSignIn}>
                {p.name}
                {p.canSignIn ? "" : " · invite pending"}
              </option>
            ))}
          </select>
          {error && <FormMessage tone="error">{error}</FormMessage>}
        </div>
        <DialogFooter>
          <Button type="button" variant="secondary" disabled={pending} onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="button"
            loading={pending}
            disabled={!userId || userId === job.assignedTo}
            onClick={() =>
              start(async () => {
                const result = await assignWorkOrder(job.id, userId);
                if (result.error) setError(result.error);
                else onDone(result.success ?? "Assigned.");
              })
            }
          >
            {job.assignedTo ? "Reassign" : "Assign"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function EditWorkDialog({ job, onClose, onDone }: { job: WorkOrderRow; onClose: () => void; onDone: Done }) {
  const [state, action, pending] = useActionState(async (prev: ActionState, fd: FormData) => {
    const result = await updateWorkOrder(job.id, prev, fd);
    if (result.success) onDone(result.success);
    return result;
  }, initialActionState);
  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent size="md">
        <form action={action} noValidate className="contents">
          <DialogHeader>
            <DialogTitle className="text-card-title">Edit {displayCode(job.code)}</DialogTitle>
            <DialogDescription>The number, type and checklist stay as they are.</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-4">
            <TextField label="Title" name="title" maxLength={160} defaultValue={job.title} />
            <div className="grid gap-4 sm:grid-cols-2">
              <SelectField label="Priority" name="priority" defaultValue={job.priority} options={PRIORITY_OPTIONS} />
              <TextField label="Due date" name="due_on" placeholder="DD-MM-YYYY" inputMode="numeric" defaultValue={formatDate(job.dueOn)} />
            </div>
            <TextArea label={job.kind === "corrective" ? "What's wrong" : "Scope"} name="issue_logged" optional maxLength={2000} defaultValue={job.issueLogged ?? ""} />
            <TextArea label="Instructions to the field" name="instructions" optional maxLength={2000} defaultValue={job.instructions ?? ""} />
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

/** Corrective: "Log breakdown resolution" (problem found optional, solution
 *  required, parts used) → Complete and return to service. */
export function ResolveDialog({ job, onClose, onDone }: { job: WorkOrderRow; onClose: () => void; onDone: Done }) {
  const [state, action, pending] = useActionState(async (prev: ActionState, fd: FormData) => {
    const result = await resolveBreakdown(job.id, prev, fd);
    if (result.success) onDone(result.success);
    return result;
  }, initialActionState);
  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent size="md">
        <form action={action} noValidate className="contents">
          <DialogHeader>
            <DialogTitle className="text-card-title">Log breakdown resolution · {displayCode(job.code)}</DialogTitle>
            <DialogDescription>
              {job.title}
              {job.assetName ? ` · ${job.assetCode} ${job.assetName}` : ""}. Completing returns the asset to service.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-4">
            <TextArea label="Problem found" name="diagnosis" optional maxLength={2000} defaultValue={job.diagnosis ?? ""} />
            <TextArea label="What was done to fix it" name="solution" maxLength={2000} defaultValue={job.solution ?? ""} />
            <TextArea
              label="Parts used"
              name="parts"
              optional
              maxLength={4000}
              defaultValue={partsText(job.partsUsed).split("; ").filter(Boolean).join("\n")}
              placeholder={"One per line, e.g.\nR32 gas × 1\nCapacitor × 2"}
            />
            {state.error && <FormMessage tone="error">{state.error}</FormMessage>}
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
      </DialogContent>
    </Dialog>
  );
}

export function CancelWorkDialog({ job, onClose, onDone }: { job: WorkOrderRow; onClose: () => void; onDone: Done }) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle className="text-card-title">Cancel {displayCode(job.code)}?</DialogTitle>
          <DialogDescription>Jobs are never deleted; a cancelled job stays on record with your reason.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3">
          <TextField label="Why" name="cancel_reason" maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Raised twice" />
          {error && <FormMessage tone="error">{error}</FormMessage>}
        </div>
        <DialogFooter>
          <Button type="button" variant="secondary" disabled={pending} onClick={onClose}>
            Keep the job
          </Button>
          <Button
            type="button"
            variant="destructive"
            loading={pending}
            disabled={!reason.trim()}
            onClick={() =>
              start(async () => {
                const result = await cancelWorkOrder(job.id, reason);
                if (result.error) setError(result.error);
                else onDone(result.success ?? "Cancelled.");
              })
            }
          >
            Cancel job
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
