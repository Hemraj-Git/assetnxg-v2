"use client";

import { useActionState, useMemo, useState, useTransition } from "react";
import { Camera } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { DateField } from "@/components/ui/date-field";
import { FormMessage, SelectField, TextField, inputClass } from "@/components/ui/field";
import { formatDate } from "@/lib/dates";
import { initialActionState, type ActionState } from "@/lib/form-actions";
import { CHECKPOINT_LABEL, RESULT_LABEL, inspectionGap, inspectionOutcome, type Answers, type CheckpointValue } from "@/lib/inspections";
import { REPEAT_LABEL } from "@/lib/templates";
import { cn } from "cn";
import type { Assignee } from "../work-orders/data";
import { assignInspection, cancelInspection, conductInspection, createInspection } from "./actions";
import type { InspectionRefs, InspectionRow } from "./data";

type Done = (message: string) => void;

function PersonSelect({ people, id, value, onChange, optional }: { people: Assignee[]; id: string; value?: string; onChange?: (v: string) => void; optional?: boolean }) {
  return (
    <select
      id={id}
      name={id}
      {...(onChange ? { value: value ?? "", onChange: (e) => onChange(e.target.value) } : { defaultValue: value ?? "" })}
      className={cn(inputClass, "cursor-pointer pr-8")}
    >
      <option value="">{optional ? "No one yet" : "Choose…"}</option>
      {people.map((p) => (
        <option key={p.id} value={p.id} disabled={!p.canSignIn}>
          {p.name}
          {p.canSignIn ? "" : " · invite pending"}
        </option>
      ))}
    </select>
  );
}

export function CreateInspectionDialog({
  refs,
  people,
  today,
  onClose,
  onDone,
}: {
  refs: InspectionRefs;
  people: Assignee[];
  today: string;
  onClose: () => void;
  onDone: Done;
}) {
  const [assetQ, setAssetQ] = useState("");
  const [assetId, setAssetId] = useState("");
  const [buildingId, setBuildingId] = useState("");
  const [state, action, pending] = useActionState(async (prev: ActionState, fd: FormData) => {
    const result = await createInspection(prev, fd);
    if (result.success) onDone(result.success);
    return result;
  }, initialActionState);
  const assets = useMemo(() => {
    const needle = assetQ.trim().toLowerCase();
    return refs.assets.filter((a) => !needle || `${a.code} ${a.name}`.toLowerCase().includes(needle)).slice(0, 200);
  }, [refs.assets, assetQ]);
  const rooms = refs.rooms.filter((r) => r.buildingId === buildingId);

  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent size="md">
        <form action={action} noValidate className="contents">
          <DialogHeader>
            <DialogTitle className="text-card-title">New inspection</DialogTitle>
            <DialogDescription>A one-off inspection. For regular ones, start a schedule from the asset or the banner above.</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-4">
            <SelectField
              label="Checklist"
              name="template_id"
              defaultValue=""
              options={[{ value: "", label: "Choose…" }, ...refs.templates.map((t) => ({ value: t.id, label: `${t.title} · ${REPEAT_LABEL[t.repeats]}` }))]}
            />
            <div className="flex flex-col gap-1.5">
              <label htmlFor="asset_id" className="text-[13px] leading-[18px] font-medium">
                Asset <span className="text-xs font-normal text-text-3">(or choose only a room below)</span>
              </label>
              <div className="flex flex-wrap gap-2">
                <input aria-label="Search assets" value={assetQ} onChange={(e) => setAssetQ(e.target.value)} placeholder="Search ID or name" className={cn(inputClass, "h-9 max-w-56")} />
                <select id="asset_id" name="asset_id" value={assetId} onChange={(e) => setAssetId(e.target.value)} className={cn(inputClass, "min-w-0 flex-1 cursor-pointer pr-8")}>
                  <option value="">No asset</option>
                  {assets.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.code} · {a.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            {!assetId && (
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
                  label="Room"
                  name="room_id"
                  disabled={!buildingId}
                  options={[{ value: "", label: buildingId ? "Choose…" : "Choose a building first" }, ...rooms.map((r) => ({ value: r.id, label: `${r.name} · ${r.code}` }))]}
                />
              </div>
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              <DateField label="Due date" name="due_on" defaultValue={formatDate(today)} />
              <div className="flex flex-col gap-1.5">
                <label htmlFor="assigned_to" className="flex items-baseline gap-1.5 text-[13px] leading-[18px] font-medium">
                  Inspector <span className="text-xs font-normal text-text-3">(optional)</span>
                </label>
                <PersonSelect people={people} id="assigned_to" optional />
              </div>
            </div>
            <TextField label="Title" name="title" optional maxLength={160} placeholder="The checklist's name is used if empty" />
            <div className="flex flex-col gap-1.5">
              <label htmlFor="instructions" className="flex items-baseline gap-1.5 text-[13px] leading-[18px] font-medium">
                Instructions <span className="text-xs font-normal text-text-3">(optional)</span>
              </label>
              <textarea id="instructions" name="instructions" rows={3} maxLength={2000} className={cn(inputClass, "h-auto min-h-20 py-2")} />
              <p className="text-xs leading-4 text-text-3">Shown on the inspector&apos;s phone.</p>
            </div>
            {state.error && <FormMessage tone="error">{state.error}</FormMessage>}
          </div>
          <DialogFooter>
            <Button type="button" variant="secondary" disabled={pending} onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" loading={pending}>
              Create inspection
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function AssignInspectionDialog({ inspection, people, onClose, onDone }: { inspection: InspectionRow; people: Assignee[]; onClose: () => void; onDone: Done }) {
  const [userId, setUserId] = useState(inspection.assignedTo ?? "");
  const [note, setNote] = useState(inspection.instructions ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle className="text-card-title">
            {inspection.assignedTo ? "Reassign" : "Assign"} · {inspection.code}
          </DialogTitle>
          <DialogDescription>Any staff member can inspect. They are notified.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3">
          <label htmlFor="inspector" className="sr-only">
            Inspector
          </label>
          <PersonSelect people={people} id="inspector" value={userId} onChange={setUserId} />
          <label htmlFor="assign-instructions" className="text-[13px] leading-[18px] font-medium">
            Instructions <span className="text-xs font-normal text-text-3">(optional, shown on their phone)</span>
          </label>
          <textarea id="assign-instructions" rows={3} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} className={cn(inputClass, "h-auto min-h-20 py-2")} />
          {error && <FormMessage tone="error">{error}</FormMessage>}
        </div>
        <DialogFooter>
          <Button type="button" variant="secondary" disabled={pending} onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="button"
            loading={pending}
            disabled={!userId}
            onClick={() =>
              start(async () => {
                const r = await assignInspection(inspection.id, userId, note);
                if (r.error) setError(r.error);
                else onDone(r.success ?? "Assigned.");
              })
            }
          >
            {inspection.assignedTo ? "Reassign" : "Assign"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Conduct from the desk (02: "Perform inspection"): each checkpoint Pass /
 *  Fail / N/A, "What is wrong" on Fail, overall remarks. Photos come from the
 *  field app; a checkpoint that needs one can't be passed here without it. */
export function ConductDialog({ inspection, onClose, onDone }: { inspection: InspectionRow; onClose: () => void; onDone: Done }) {
  const [answers, setAnswers] = useState<Answers>(inspection.answers);
  const [submit, setSubmit] = useState(false);
  const [state, action, pending] = useActionState(async (prev: ActionState, fd: FormData) => {
    const result = await conductInspection(inspection.id, submit, prev, fd);
    if (result.success) onDone(result.success);
    return result;
  }, initialActionState);
  const gap = inspectionGap(inspection.checklist, answers);
  const outcome = inspectionOutcome(inspection.checklist, answers);
  const set = (key: string, patch: Partial<{ value: CheckpointValue | ""; remarks: string }>) =>
    setAnswers((a) => ({ ...a, [key]: { ...a[key], ...patch } }));

  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent size="lg">
        <form action={action} noValidate className="contents">
          <DialogHeader>
            <DialogTitle className="text-card-title">Conduct {inspection.code}</DialogTitle>
            <DialogDescription>
              {inspection.title}
              {inspection.assetCode ? ` · ${inspection.assetCode} ${inspection.assetName}` : ` · ${inspection.place}`}
              {inspection.templateVersion ? ` · checklist v${inspection.templateVersion}` : ""}
            </DialogDescription>
          </DialogHeader>
          <ol className="flex max-h-[55vh] flex-col overflow-y-auto rounded-sm border border-border">
            {inspection.checklist.map((c, i) => {
              const a = answers[c.key] ?? {};
              const value = (a.value ?? "") as CheckpointValue | "";
              return (
                <li key={c.key} className="flex flex-col gap-2 border-b border-border px-3 py-3 last:border-b-0">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <span className="min-w-0 flex-1 text-cell">
                      <span className="text-text-3 tabular-nums">{i + 1}.</span> {c.text}
                      {c.mandatory && <span className="text-text-3"> · required</span>}
                      {c.instructions && <span className="block text-small text-text-3">{c.instructions}</span>}
                    </span>
                    <input type="hidden" name={`value:${c.key}`} value={value} />
                    <span role="radiogroup" aria-label={c.text} className="flex gap-1">
                      {(["pass", "fail", "na"] as const).map((v) => (
                        <button
                          key={v}
                          type="button"
                          role="radio"
                          aria-checked={value === v}
                          onClick={() => set(c.key, { value: value === v ? "" : v })}
                          className={cn(
                            "h-8 rounded-sm border px-3 text-[13px] font-medium",
                            value === v
                              ? v === "fail"
                                ? "border-danger bg-danger-tint text-danger-ink"
                                : v === "pass"
                                  ? "border-success bg-success-tint text-success-ink"
                                  : "border-border-strong bg-sunken"
                              : "border-border hover:bg-sunken",
                          )}
                        >
                          {CHECKPOINT_LABEL[v]}
                        </button>
                      ))}
                    </span>
                  </div>
                  {(value === "fail" || a.remarks) && (
                    <input
                      name={`remarks:${c.key}`}
                      aria-label={`What is wrong: ${c.text}`}
                      value={a.remarks ?? ""}
                      onChange={(e) => set(c.key, { remarks: e.target.value })}
                      maxLength={500}
                      placeholder="What is wrong"
                      className={cn(inputClass, "h-8 text-[13px]")}
                    />
                  )}
                  {c.photoRequired && (
                    <span className="flex items-center gap-1.5 text-small text-text-3">
                      <Camera aria-hidden className="size-3.5" />
                      {a.photo ? "Photo taken in the field." : "Needs a photo, taken in the field app (N/A needs none)."}
                    </span>
                  )}
                </li>
              );
            })}
          </ol>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="remarks" className="flex items-baseline gap-1.5 text-[13px] leading-[18px] font-medium">
              Remarks <span className="text-xs font-normal text-text-3">(optional)</span>
            </label>
            <textarea id="remarks" name="remarks" rows={2} maxLength={2000} defaultValue={inspection.remarks ?? ""} className={cn(inputClass, "h-auto min-h-16 py-2")} />
          </div>
          <p className="text-small text-text-2">
            {gap ? gap : `Ready to submit. The result will be ${RESULT_LABEL[outcome]}${outcome === "fail" ? ", and a corrective job is made for what failed" : ""}.`}
          </p>
          {state.error && <FormMessage tone="error">{state.error}</FormMessage>}
          <DialogFooter>
            <Button type="button" variant="secondary" disabled={pending} onClick={onClose}>
              Close
            </Button>
            <Button type="submit" variant="secondary" loading={pending && !submit} onClick={() => setSubmit(false)}>
              Save for later
            </Button>
            <Button type="submit" loading={pending && submit} disabled={Boolean(gap)} onClick={() => setSubmit(true)}>
              Submit inspection
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function CancelInspectionDialog({ inspection, onClose, onDone }: { inspection: InspectionRow; onClose: () => void; onDone: Done }) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle className="text-card-title">Cancel {inspection.code}?</DialogTitle>
          <DialogDescription>It stays on record with your reason.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3">
          <TextField label="Why" name="reason" maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />
          {error && <FormMessage tone="error">{error}</FormMessage>}
        </div>
        <DialogFooter>
          <Button type="button" variant="secondary" disabled={pending} onClick={onClose}>
            Keep it
          </Button>
          <Button
            type="button"
            variant="destructive"
            loading={pending}
            disabled={!reason.trim()}
            onClick={() =>
              start(async () => {
                const r = await cancelInspection(inspection.id, reason);
                if (r.error) setError(r.error);
                else onDone(r.success ?? "Cancelled.");
              })
            }
          >
            Cancel inspection
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
