"use client";

import { useState, useTransition } from "react";
import { FormProvider, useWatch } from "react-hook-form";
import { FormDate, FormRootError, FormSelect, FormText, FormTextarea } from "@/components/form/fields";
import { ReasonDialog } from "@/components/form/reason-dialog";
import { useZodForm } from "@/components/form/use-zod-form";
import { makeJobSchema, raiseRequestSchema, slaHoursSchema, type MakeJobValues, type RaiseRequestValues, type SlaHoursValues } from "@/lib/schemas/request";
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
import { inputClass } from "@/components/ui/field";
import { PRIORITY_LABEL, SLA_PRIORITIES } from "@/lib/categories";
import { formatDate } from "@/lib/dates";
import { REQUEST_KIND_LABEL, type RequestKind, type SlaHours } from "@/lib/service-requests";
import { cn } from "cn";
import type { Assignee } from "../work-orders/data";
import { dismissRequest, makeJob, raiseRequest, saveSlaHours } from "./actions";
import type { RequestRefs, RequestRow } from "./data";

type Done = (message: string) => void;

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
  const form = useZodForm<RaiseRequestValues>(
    raiseRequestSchema((roomId) => refs.assets.some((a) => a.roomId === roomId)),
    { kind: kinds[0] === "housekeeping" ? "housekeeping" : "maintenance", buildingId: "", roomId: "", assetId: "", priority: "medium", title: "", description: "" },
  );
  const kind = useWatch({ control: form.control, name: "kind" });
  const buildingId = useWatch({ control: form.control, name: "buildingId" });
  const roomId = useWatch({ control: form.control, name: "roomId" });
  const assetId = useWatch({ control: form.control, name: "assetId" });
  const priority = useWatch({ control: form.control, name: "priority" });
  const [pending, start] = useTransition();
  const rooms = refs.rooms.filter((r) => r.buildingId === buildingId);
  const equipment = refs.assets.filter((a) => a.roomId === roomId);
  const asset = equipment.find((a) => a.id === assetId);
  const locked = asset?.lockedPriority ?? null;
  const shown = locked ?? priority;
  const submit = form.handleSubmit((v) =>
    start(async () => {
      // The equipment's priority wins (the database sets it too).
      const result = await raiseRequest({ ...v, priority: locked ?? v.priority });
      if (result.error) form.setError("root.server", { message: result.error });
      else onDone(result.success ?? "Raised.");
    }),
  );

  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent size="md">
        <FormProvider {...form}>
          <form onSubmit={submit} noValidate className="contents">
            <DialogHeader>
              <DialogTitle className="text-card-title">Raise a request</DialogTitle>
              <DialogDescription>Raised from the desk, in your name. The number (SR-…) is given when you save.</DialogDescription>
            </DialogHeader>
            <div className="flex flex-col gap-4">
              {kinds.length > 1 && <FormSelect label="Type" name="kind" options={kinds.map((k) => ({ value: k, label: REQUEST_KIND_LABEL[k] }))} className="sm:max-w-60" />}
              <div className="grid gap-4 sm:grid-cols-2">
                <FormSelect
                  label="Building"
                  name="buildingId"
                  onChange={() => {
                    form.setValue("roomId", "");
                    form.setValue("assetId", "");
                  }}
                  options={[{ value: "", label: "Choose…" }, ...refs.buildings.map((b) => ({ value: b.id, label: b.name }))]}
                />
                <FormSelect
                  label="Room"
                  name="roomId"
                  disabled={!buildingId}
                  onChange={() => form.setValue("assetId", "")}
                  options={[{ value: "", label: buildingId ? "Choose…" : "Choose a building first" }, ...rooms.map((r) => ({ value: r.id, label: `${r.name} · ${r.code}` }))]}
                />
              </div>
              {roomId && equipment.length > 0 && (
                <FormSelect
                  label="Equipment"
                  name="assetId"
                  optional={kind === "housekeeping"}
                  options={[{ value: "", label: kind === "housekeeping" ? "Not about one item" : "Choose…" }, ...equipment.map((a) => ({ value: a.id, label: `${a.code} · ${a.name}` }))]}
                  help={kind === "maintenance" ? "Required: this room has equipment." : undefined}
                />
              )}
              <div className="flex flex-col gap-1.5 sm:max-w-80">
                {locked ? (
                  <>
                    <span className="text-[13px] leading-[18px] font-medium">Priority</span>
                    <p className="flex h-9 items-center gap-2 rounded-sm border border-border bg-sunken px-2.5 text-body text-text-2">
                      <Lock aria-hidden className="size-3.5" /> {PRIORITY_LABEL[locked]} · set by the equipment
                    </p>
                  </>
                ) : (
                  <FormSelect label="Priority" name="priority" options={SLA_PRIORITIES.map((p) => ({ value: p, label: PRIORITY_LABEL[p] }))} />
                )}
                <p className="text-xs leading-4 text-text-3">To be resolved within {sla[shown as keyof SlaHours]} hours.</p>
              </div>
              <FormText label="Title" name="title" optional maxLength={160} placeholder="Short summary; the description is used if empty" />
              <FormTextarea label="What's the problem" name="description" maxLength={2000} placeholder="What happens, where exactly, since when" />
              <FormRootError />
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
        </FormProvider>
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
  const form = useZodForm<MakeJobValues>(makeJobSchema, { assignedTo: "", dueOn: formatDate(request.dueAt, timeZone), instructions: "" });
  const [pending, start] = useTransition();
  const submit = form.handleSubmit((v) =>
    start(async () => {
      const result = await makeJob(request.id, v);
      if (result.error) form.setError("root.server", { message: result.error });
      else onDone(result.success ?? "Job created.");
    }),
  );
  const cleaning = request.kind === "housekeeping" || request.kind === "cleaning";
  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent size="md">
        <FormProvider {...form}>
          <form onSubmit={submit} noValidate className="contents">
            <DialogHeader>
              <DialogTitle className="text-card-title">
                {cleaning ? "Create cleaning job" : "Create corrective job"} · {request.code}
              </DialogTitle>
              <DialogDescription>{request.title}. The job carries the request&apos;s place, equipment and priority.</DialogDescription>
            </DialogHeader>
            <div className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <label htmlFor="assignedTo" className="flex items-baseline gap-1.5 text-[13px] leading-[18px] font-medium">
                  Assign to <span className="text-xs font-normal text-text-3">(optional)</span>
                </label>
                <select id="assignedTo" className={cn(inputClass, "cursor-pointer pr-8")} {...form.register("assignedTo")}>
                  <option value="">No one yet (Pending Assignment)</option>
                  {people.map((p) => (
                    <option key={p.id} value={p.id} disabled={!p.canSignIn}>
                      {p.name}
                      {p.canSignIn ? "" : " · invite pending"}
                    </option>
                  ))}
                </select>
              </div>
              <FormDate label="Due date" name="dueOn" help="Defaults to the request's SLA deadline." className="sm:max-w-56" />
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

export function DismissDialog({ request, onClose, onDone }: { request: RequestRow; onClose: () => void; onDone: Done }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <ReasonDialog
      title={`Close ${request.code} without a job?`}
      description={
        <>
          {request.requesterName} is told it was closed, with your reason.
          {error && <span className="mt-2 block font-medium text-danger">{error}</span>}
        </>
      }
      label="Reason"
      placeholder="e.g. Raised twice; see SR-2026-0041"
      required
      requiredMessage="Say why the request is closed. The requester will see it."
      max={300}
      button="Close request"
      backLabel="Keep it open"
      destructive
      pending={pending}
      onClose={onClose}
      onConfirm={(reason) =>
        start(async () => {
          const r = await dismissRequest(request.id, reason);
          if (r.error) setError(r.error);
          else onDone(r.success ?? "Closed.");
        })
      }
    />
  );
}

export function SlaDialog({ sla, onClose, onDone }: { sla: SlaHours; onClose: () => void; onDone: Done }) {
  const form = useZodForm<SlaHoursValues>(slaHoursSchema, { critical: String(sla.critical), high: String(sla.high), medium: String(sla.medium), low: String(sla.low) });
  const [pending, start] = useTransition();
  const submit = form.handleSubmit((v) =>
    start(async () => {
      const result = await saveSlaHours(v);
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
              <DialogTitle className="text-card-title">SLA hours</DialogTitle>
              <DialogDescription>How long each priority has to be resolved. Changes apply to new requests only.</DialogDescription>
            </DialogHeader>
            <div className="grid grid-cols-2 gap-4">
              {(SLA_PRIORITIES as readonly (keyof SlaHours)[]).map((p) => (
                <FormText key={p} label={PRIORITY_LABEL[p]} name={p} inputMode="numeric" suffix="hours" />
              ))}
            </div>
            <FormRootError />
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
