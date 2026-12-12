"use client";

import { useMemo, useState, useTransition } from "react";
import { FormProvider, useFormContext, useWatch } from "react-hook-form";
import { FormDate, FormRootError, FormSelect, FormText, FormTextarea, useFieldError } from "@/components/form/fields";
import { ReasonDialog } from "@/components/form/reason-dialog";
import { useZodForm } from "@/components/form/use-zod-form";
import { assignInspectionSchema, conductSchema, createInspectionSchema, type AssignInspectionValues, type ConductValues, type CreateInspectionValues } from "@/lib/schemas/inspection";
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
import { inputClass } from "@/components/ui/field";
import { formatDate } from "@/lib/dates";
import { CHECKPOINT_LABEL, RESULT_LABEL, inspectionGap, inspectionOutcome, type Answers, type CheckpointValue } from "@/lib/inspections";
import { REPEAT_LABEL } from "@/lib/templates";
import { cn } from "cn";
import type { Assignee } from "../work-orders/data";
import { assignInspection, cancelInspection, conductInspection, createInspection } from "./actions";
import type { InspectionRefs, InspectionRow } from "./data";

type Done = (message: string) => void;

/** People to assign: invite-pending shown but not selectable. Inside a form. */
function PersonSelect({ people, name, optional, label }: { people: Assignee[]; name: string; optional?: boolean; label: string }) {
  const { register } = useFormContext();
  const error = useFieldError(name);
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={name} className="flex items-baseline gap-1.5 text-[13px] leading-[18px] font-medium">
        {label}
        {optional && <span className="text-xs font-normal text-text-3">(optional)</span>}
      </label>
      <select id={name} aria-invalid={error ? true : undefined} className={cn(inputClass, "cursor-pointer pr-8")} {...register(name)}>
        <option value="">{optional ? "No one yet" : "Choose…"}</option>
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
  const form = useZodForm<CreateInspectionValues>(createInspectionSchema, {
    templateId: "",
    assetId: "",
    buildingId: "",
    roomId: "",
    dueOn: formatDate(today),
    assignedTo: "",
    title: "",
    instructions: "",
  });
  const assetId = useWatch({ control: form.control, name: "assetId" });
  const buildingId = useWatch({ control: form.control, name: "buildingId" });
  const assetError = useFieldError("assetId", form.control);
  // The asset search only narrows the list; it isn't saved.
  const [assetQ, setAssetQ] = useState("");
  const [pending, start] = useTransition();
  const submit = form.handleSubmit((v) =>
    start(async () => {
      const result = await createInspection(v);
      if (result.error) form.setError("root.server", { message: result.error });
      else onDone(result.success ?? "Created.");
    }),
  );

  const assets = useMemo(() => {
    const needle = assetQ.trim().toLowerCase();
    return refs.assets.filter((a) => !needle || `${a.code} ${a.name}`.toLowerCase().includes(needle)).slice(0, 200);
  }, [refs.assets, assetQ]);
  const rooms = refs.rooms.filter((r) => r.buildingId === buildingId);

  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent size="md">
        <FormProvider {...form}>
          <form onSubmit={submit} noValidate className="contents">
            <DialogHeader>
              <DialogTitle className="text-card-title">New inspection</DialogTitle>
              <DialogDescription>A one-off inspection. For regular ones, start a schedule from the asset or the banner above.</DialogDescription>
            </DialogHeader>
            <div className="flex flex-col gap-4">
              <FormSelect
                label="Checklist"
                name="templateId"
                options={[{ value: "", label: "Choose…" }, ...refs.templates.map((t) => ({ value: t.id, label: `${t.title} · ${REPEAT_LABEL[t.repeats]}` }))]}
              />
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
              {!assetId && (
                <div className="grid gap-4 sm:grid-cols-2">
                  <FormSelect
                    label="Building"
                    name="buildingId"
                    onChange={() => form.setValue("roomId", "")}
                    options={[{ value: "", label: "Choose…" }, ...refs.buildings.map((b) => ({ value: b.id, label: b.name }))]}
                  />
                  <FormSelect
                    label="Room"
                    name="roomId"
                    disabled={!buildingId}
                    onChange={() => form.clearErrors("assetId")}
                    options={[{ value: "", label: buildingId ? "Choose…" : "Choose a building first" }, ...rooms.map((r) => ({ value: r.id, label: `${r.name} · ${r.code}` }))]}
                  />
                </div>
              )}
              <div className="grid gap-4 sm:grid-cols-2">
                <FormDate label="Due date" name="dueOn" />
                <PersonSelect people={people} name="assignedTo" label="Inspector" optional />
              </div>
              <FormText label="Title" name="title" optional maxLength={160} placeholder="The checklist's name is used if empty" />
              <FormTextarea label="Instructions" name="instructions" optional maxLength={2000} help="Shown on the inspector's phone." />
              <FormRootError />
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
        </FormProvider>
      </DialogContent>
    </Dialog>
  );
}

export function AssignInspectionDialog({ inspection, people, onClose, onDone }: { inspection: InspectionRow; people: Assignee[]; onClose: () => void; onDone: Done }) {
  const form = useZodForm<AssignInspectionValues>(assignInspectionSchema, { assignedTo: inspection.assignedTo ?? "", instructions: inspection.instructions ?? "" });
  const userId = useWatch({ control: form.control, name: "assignedTo" });
  const [pending, start] = useTransition();
  const submit = form.handleSubmit((v) =>
    start(async () => {
      const r = await assignInspection(inspection.id, v.assignedTo, v.instructions);
      if (r.error) form.setError("root.server", { message: r.error });
      else onDone(r.success ?? "Assigned.");
    }),
  );
  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent size="sm">
        <FormProvider {...form}>
          <form onSubmit={submit} noValidate className="contents">
            <DialogHeader>
              <DialogTitle className="text-card-title">
                {inspection.assignedTo ? "Reassign" : "Assign"} · {inspection.code}
              </DialogTitle>
              <DialogDescription>Any staff member can inspect. They are notified.</DialogDescription>
            </DialogHeader>
            <div className="flex flex-col gap-3">
              <PersonSelect people={people} name="assignedTo" label="Inspector" />
              <FormTextarea label="Instructions" name="instructions" optional maxLength={2000} help="Shown on their phone." />
              <FormRootError />
            </div>
            <DialogFooter>
              <Button type="button" variant="secondary" disabled={pending} onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" loading={pending} disabled={!userId}>
                {inspection.assignedTo ? "Reassign" : "Assign"}
              </Button>
            </DialogFooter>
          </form>
        </FormProvider>
      </DialogContent>
    </Dialog>
  );
}

/** Conduct from the desk (02: "Perform inspection"): each checkpoint Pass /
 *  Fail / N/A, "What is wrong" on Fail, overall remarks. Photos come from the
 *  field app; a checkpoint that needs one can't be passed here without it. */
export function ConductDialog({ inspection, onClose, onDone }: { inspection: InspectionRow; onClose: () => void; onDone: Done }) {
  const form = useZodForm<ConductValues>(conductSchema, {
    answers: Object.fromEntries(
      inspection.checklist.map((c) => {
        const a = inspection.answers[c.key] ?? {};
        return [c.key, { value: (a.value ?? "") as ConductValues["answers"][string]["value"], remarks: a.remarks ?? "" }];
      }),
    ),
    remarks: inspection.remarks ?? "",
  });
  const typed = (useWatch({ control: form.control, name: "answers" }) ?? {}) as ConductValues["answers"];
  // The answers as the rules read them, with photos already taken in the field.
  const answers: Answers = Object.fromEntries(
    inspection.checklist.map((c) => [c.key, { ...inspection.answers[c.key], value: typed[c.key]?.value || undefined, remarks: typed[c.key]?.remarks || undefined }]),
  );
  const [complete, setComplete] = useState(false);
  const [pending, start] = useTransition();
  const save = (submit: boolean) => {
    setComplete(submit);
    void form.handleSubmit((v) =>
      start(async () => {
        const result = await conductInspection(inspection.id, submit, v);
        if (result.error) form.setError("root.server", { message: result.error });
        else onDone(result.success ?? "Saved.");
      }),
    )();
  };
  const gap = inspectionGap(inspection.checklist, answers);
  const outcome = inspectionOutcome(inspection.checklist, answers);

  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent size="lg">
        <FormProvider {...form}>
          <form
            noValidate
            className="contents"
            onSubmit={(e) => {
              e.preventDefault();
              save(false);
            }}
          >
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
                const value = (typed[c.key]?.value ?? "") as CheckpointValue | "";
                return (
                  <li key={c.key} className="flex flex-col gap-2 border-b border-border px-3 py-3 last:border-b-0">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <span className="min-w-0 flex-1 text-cell">
                        <span className="text-text-3 tabular-nums">{i + 1}.</span> {c.text}
                        {c.mandatory && <span className="text-text-3"> · required</span>}
                        {c.instructions && <span className="block text-small text-text-3">{c.instructions}</span>}
                      </span>
                      <span role="radiogroup" aria-label={c.text} className="flex gap-1">
                        {(["pass", "fail", "na"] as const).map((v) => (
                          <button
                            key={v}
                            type="button"
                            role="radio"
                            aria-checked={value === v}
                            onClick={() => form.setValue(`answers.${c.key}.value`, value === v ? "" : v, { shouldDirty: true })}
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
                        aria-label={`What is wrong: ${c.text}`}
                        maxLength={500}
                        placeholder="What is wrong"
                        className={cn(inputClass, "h-8 text-[13px]")}
                        {...form.register(`answers.${c.key}.remarks`)}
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
            <FormTextarea label="Remarks" name="remarks" optional rows={2} maxLength={2000} />
            <p className="text-small text-text-2">
              {gap ? gap : `Ready to submit. The result will be ${RESULT_LABEL[outcome]}${outcome === "fail" ? ", and a corrective job is made for what failed" : ""}.`}
            </p>
            <FormRootError />
            <DialogFooter>
              <Button type="button" variant="secondary" disabled={pending} onClick={onClose}>
                Close
              </Button>
              <Button type="button" variant="secondary" loading={pending && !complete} onClick={() => save(false)}>
                Save for later
              </Button>
              <Button type="button" loading={pending && complete} disabled={Boolean(gap)} onClick={() => save(true)}>
                Submit inspection
              </Button>
            </DialogFooter>
          </form>
        </FormProvider>
      </DialogContent>
    </Dialog>
  );
}

export function CancelInspectionDialog({ inspection, onClose, onDone }: { inspection: InspectionRow; onClose: () => void; onDone: Done }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <ReasonDialog
      title={`Cancel ${inspection.code}?`}
      description={
        <>
          It stays on record with your reason.
          {error && <span className="mt-2 block font-medium text-danger">{error}</span>}
        </>
      }
      label="Why"
      required
      requiredMessage="Say why the inspection is cancelled."
      max={300}
      button="Cancel inspection"
      backLabel="Keep it"
      destructive
      pending={pending}
      onClose={onClose}
      onConfirm={(reason) =>
        start(async () => {
          const r = await cancelInspection(inspection.id, reason);
          if (r.error) setError(r.error);
          else onDone(r.success ?? "Cancelled.");
        })
      }
    />
  );
}
