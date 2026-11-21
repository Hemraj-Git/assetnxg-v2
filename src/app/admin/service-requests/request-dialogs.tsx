"use client";

import { useActionState, useState, useTransition } from "react";
import { Lock } from "lucide-react";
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
import { REQUEST_KIND_LABEL, type RequestKind, type SlaHours } from "@/lib/service-requests";
import { cn } from "cn";
import type { Assignee } from "../work-orders/data";
import { dismissRequest, makeJob, raiseRequest, saveSlaHours } from "./actions";
import type { RequestRefs, RequestRow } from "./data";

type Done = (message: string) => void;

function Area({ label, name, optional, placeholder, help }: { label: string; name: string; optional?: boolean; placeholder?: string; help?: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={name} className="flex items-baseline gap-1.5 text-[13px] leading-[18px] font-medium">
        {label}
        {optional && <span className="text-xs font-normal text-text-3">(optional)</span>}
      </label>
      <textarea id={name} name={name} rows={3} maxLength={2000} placeholder={placeholder} className={cn(inputClass, "h-auto min-h-20 py-2")} />
      {help && <p className="text-xs leading-4 text-text-3">{help}</p>}
    </div>
  );
}

/** Desk form (02 "Create"): type, room, equipment (that room's only;
 *  required for maintenance when it has any), priority locked from the
 *  equipment, title, description. */
export function RaiseRequestDialog({
  kinds,
  refs,
  sla,
  onClose,
  onDone,
}: {
  kinds: RequestKind[];
  refs: RequestRefs;
  sla: SlaHours;
  onClose: () => void;
  onDone: Done;
}) {
  const [kind, setKind] = useState<RequestKind>(kinds[0]);
  const [buildingId, setBuildingId] = useState("");
  const [roomId, setRoomId] = useState("");
  const [assetId, setAssetId] = useState("");
  const [priority, setPriority] = useState("medium");
  const [state, action, pending] = useActionState(async (prev: ActionState, fd: FormData) => {
    const result = await raiseRequest(prev, fd);
    if (result.success) onDone(result.success);
    return result;
  }, initialActionState);

  const rooms = refs.rooms.filter((r) => r.buildingId === buildingId);
  const equipment = refs.assets.filter((a) => a.roomId === roomId);
  const asset = equipment.find((a) => a.id === assetId);
  const locked = asset?.lockedPriority ?? null;
  const shown = locked ?? priority;

  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent size="md">
        <form action={action} noValidate className="contents">
          <DialogHeader>
            <DialogTitle className="text-card-title">Raise a request</DialogTitle>
            <DialogDescription>Raised from the desk, in your name. The number (SR-…) is given when you save.</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-4">
            {kinds.length > 1 ? (
              <SelectField
                label="Type"
                name="kind"
                value={kind}
                onChange={(e) => setKind(e.target.value as RequestKind)}
                options={kinds.map((k) => ({ value: k, label: REQUEST_KIND_LABEL[k] }))}
                className="sm:max-w-60"
              />
            ) : (
              <input type="hidden" name="kind" value={kind} />
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              <SelectField
                label="Building"
                name="building_id"
                value={buildingId}
                onChange={(e) => {
                  setBuildingId(e.target.value);
                  setRoomId("");
                  setAssetId("");
                }}
                options={[{ value: "", label: "Choose…" }, ...refs.buildings.map((b) => ({ value: b.id, label: b.name }))]}
              />
              <SelectField
                label="Room"
                name="room_id"
                value={roomId}
                disabled={!buildingId}
                onChange={(e) => {
                  setRoomId(e.target.value);
                  setAssetId("");
                }}
                options={[{ value: "", label: buildingId ? "Choose…" : "Choose a building first" }, ...rooms.map((r) => ({ value: r.id, label: `${r.name} · ${r.code}` }))]}
              />
            </div>
            {roomId && equipment.length > 0 && (
              <SelectField
                label="Equipment"
                name="asset_id"
                value={assetId}
                optional={kind === "housekeeping"}
                onChange={(e) => setAssetId(e.target.value)}
                options={[{ value: "", label: kind === "housekeeping" ? "Not about one item" : "Choose…" }, ...equipment.map((a) => ({ value: a.id, label: `${a.code} · ${a.name}` }))]}
                help={kind === "maintenance" ? "Required: this room has equipment." : undefined}
              />
            )}
            <div className="flex flex-col gap-1.5 sm:max-w-80">
              <label htmlFor="priority" className="text-[13px] leading-[18px] font-medium">
                Priority
              </label>
              {locked ? (
                <>
                  <input type="hidden" name="priority" value={locked} />
                  <p id="priority" className="flex h-9 items-center gap-2 rounded-sm border border-border bg-sunken px-2.5 text-body text-text-2">
                    <Lock aria-hidden className="size-3.5" /> {PRIORITY_LABEL[locked]} · set by the equipment
                  </p>
                </>
              ) : (
                <select
                  id="priority"
                  name="priority"
                  value={priority}
                  onChange={(e) => setPriority(e.target.value)}
                  className={cn(inputClass, "cursor-pointer pr-8")}
                >
                  {SLA_PRIORITIES.map((p) => (
                    <option key={p} value={p}>
                      {PRIORITY_LABEL[p]}
                    </option>
                  ))}
                </select>
              )}
              <p className="text-xs leading-4 text-text-3">
                To be resolved within {sla[shown as keyof SlaHours]} hours.
              </p>
            </div>
            <TextField label="Title" name="title" optional maxLength={160} placeholder="Short summary; the description is used if empty" />
            <Area label="What's the problem" name="description" placeholder="What happens, where exactly, since when" />
            {state.error && <FormMessage tone="error">{state.error}</FormMessage>}
          </div>
          <DialogFooter>
            <Button type="button" variant="secondary" disabled={pending} onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" loading={pending}>
              Raise request
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Make the request's job: corrective for maintenance, cleaning for
 *  housekeeping. Assigning now puts the request In Progress. */
export function MakeJobDialog({
  request,
  people,
  timeZone,
  onClose,
  onDone,
}: {
  request: RequestRow;
  people: Assignee[];
  timeZone: string;
  onClose: () => void;
  onDone: Done;
}) {
  const [state, action, pending] = useActionState(async (prev: ActionState, fd: FormData) => {
    const result = await makeJob(request.id, prev, fd);
    if (result.success) onDone(result.success);
    return result;
  }, initialActionState);
  const cleaning = request.kind === "housekeeping" || request.kind === "cleaning";
  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent size="md">
        <form action={action} noValidate className="contents">
          <DialogHeader>
            <DialogTitle className="text-card-title">
              {cleaning ? "Create cleaning job" : "Create corrective job"} · {request.code}
            </DialogTitle>
            <DialogDescription>
              {request.title}. The job carries the request&apos;s place, equipment and priority.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="assigned_to" className="flex items-baseline gap-1.5 text-[13px] leading-[18px] font-medium">
                Assign to <span className="text-xs font-normal text-text-3">(optional)</span>
              </label>
              <select id="assigned_to" name="assigned_to" defaultValue="" className={cn(inputClass, "cursor-pointer pr-8")}>
                <option value="">No one yet (Pending Assignment)</option>
                {people.map((p) => (
                  <option key={p.id} value={p.id} disabled={!p.canSignIn}>
                    {p.name}
                    {p.canSignIn ? "" : " · invite pending"}
                  </option>
                ))}
              </select>
            </div>
            <TextField
              label="Due date"
              name="due_on"
              placeholder="DD-MM-YYYY"
              inputMode="numeric"
              defaultValue={formatDate(request.dueAt, timeZone)}
              help="Defaults to the request's SLA deadline."
              className="sm:max-w-56"
            />
            <Area label="Instructions to the field" name="instructions" optional help="Shown on the assignee's phone." />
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

export function DismissDialog({ request, onClose, onDone }: { request: RequestRow; onClose: () => void; onDone: Done }) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle className="text-card-title">Close {request.code} without a job?</DialogTitle>
          <DialogDescription>{request.requesterName} is told it was closed, with your reason.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3">
          <TextField label="Reason" name="reason" maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Raised twice; see SR-2026-0041" />
          {error && <FormMessage tone="error">{error}</FormMessage>}
        </div>
        <DialogFooter>
          <Button type="button" variant="secondary" disabled={pending} onClick={onClose}>
            Keep it open
          </Button>
          <Button
            type="button"
            variant="destructive"
            loading={pending}
            disabled={!reason.trim()}
            onClick={() =>
              start(async () => {
                const r = await dismissRequest(request.id, reason);
                if (r.error) setError(r.error);
                else onDone(r.success ?? "Closed.");
              })
            }
          >
            Close request
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function SlaDialog({ sla, onClose, onDone }: { sla: SlaHours; onClose: () => void; onDone: Done }) {
  const [state, action, pending] = useActionState(async (prev: ActionState, fd: FormData) => {
    const result = await saveSlaHours(prev, fd);
    if (result.success) onDone(result.success);
    return result;
  }, initialActionState);
  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent size="sm">
        <form action={action} noValidate className="contents">
          <DialogHeader>
            <DialogTitle className="text-card-title">SLA hours</DialogTitle>
            <DialogDescription>How long each priority has to be resolved. Changes apply to new requests only.</DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-4">
            {(SLA_PRIORITIES as readonly (keyof SlaHours)[]).map((p) => (
              <TextField key={p} label={PRIORITY_LABEL[p]} name={p} inputMode="numeric" defaultValue={String(sla[p])} suffix="hours" />
            ))}
          </div>
          {state.error && <FormMessage tone="error">{state.error}</FormMessage>}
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

