"use client";

import { useMoney } from "@/components/org-format";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { Camera, CheckCheck, CircleCheck, ClipboardList, Flag, Lock, Package, Phone, Save, Sparkles, Truck, Wrench } from "lucide-react";
import { DateField,
  Button,
  Card,
  ChecklistRow,
  ConfirmSheet,
  PhotoCapture,
  PriorityPill,
  ScreenHeader,
  SegmentedControl,
  StickyActionBar,
  TextAreaField,
  TextField,
  Toast,
  WithVendorTag,
  WorkStatusPill,
} from "@/components/field";
import { usePhotoSlots } from "@/components/field/use-photo-slots";
import { useWatch, type Path } from "react-hook-form";
import { useZodForm } from "@/components/form/use-zod-form";
import { fieldJobSchema, type FieldJobContext, type FieldJobValues } from "@/lib/schemas/field-job";
import { formatDate, parseDisplayDate } from "@/lib/dates";
import { draftProblems, floorText, jobDateText, JOB_KIND, preventiveLock, type DraftField, type SaveIntent } from "@/lib/field-jobs";
import type { ChecklistItem, RepeatInterval } from "@/lib/templates";
import { REPEAT_LABEL } from "@/lib/templates";
import type { WorkKind, WorkStatus } from "@/lib/work-orders";
import { cn } from "cn";
import { saveJob } from "../actions";
import { RepairCard, type RepairItem } from "./repair-card";
import { AssetSummary, NoteSheet, OfficeNotes, PartsList, PhotoView, ReportedIssue, Step, StepError, VendorPicker, type Part, type VendorOption } from "./sections";

type Answer = { value?: boolean | string; remarks?: string; photo?: string };

export type JobData = {
  id: string;
  code: string | null;
  kind: WorkKind;
  title: string;
  status: WorkStatus;
  priority: "critical" | "high" | "medium" | "low";
  dueOn: string;
  repeats: RepeatInterval | null;
  completedOn: string | null;
  fromRequest: boolean;
  issueLogged: string | null;
  instructions: string | null;
  checklist: ChecklistItem[];
  responses: Record<string, Answer>;
  diagnosis: string;
  solution: string;
  remarks: string;
  parts: Part[];
  doneBy: "in_house" | "vendor";
  vendorId: string;
  vendorTicketNo: string;
  vendorTechName: string;
  vendorTechPhone: string;
  vendorServiceOn: string | null;
  vendorRemarks: string;
  vendorCost: number | null;
  startPhoto: string | null;
  completionPhoto: string | null;
  jobSheet: string | null;
  asset: { name: string; code: string; model: string | null; lastServicedOn: string | null } | null;
  room: { name: string; code: string; floor: string | null; building: string } | null;
  place: string;
  request: { code: string; text: string; who: string; createdAt: string; dueAt: string; photos: string[] } | null;
  repairs: RepairItem[];
};

const itemKey = (key: string) => `item:${key}`;

function Fact({ label, value }: { label: string; value?: string | null }) {
  return (
    <div className="flex flex-col gap-0.5">
      <span className="text-[15px] font-semibold">{label}</span>
      <p className="m-0 text-[17px] leading-relaxed whitespace-pre-line text-text-2">{value?.trim() || "—"}</p>
    </div>
  );
}

export function JobForm({
  job,
  vendors: initialVendors,
  today,
  timeZone,
  backHref,
  canAddVendor,
}: {
  job: JobData;
  vendors: VendorOption[];
  today: string;
  timeZone: string;
  backHref: string;
  canAddVendor: boolean;
}) {
  const { money, symbol } = useMoney();
  const router = useRouter();
  const [saving, startSaving] = useTransition();
  const preventive = job.kind === "preventive";
  const cleaning = job.kind === "housekeeping";
  const lock = preventiveLock(job, today);
  const finished = job.status === "completed" || job.status === "cancelled";
  const readOnly = finished || !!lock;
  const number = job.code ?? (cleaning ? "Cleaning task" : "Work order");
  // A clean-up raised from a request shows the request and before / after
  // photos, not the routine checklist (02 "Housekeeping").
  const items = useMemo(() => (cleaning && job.fromRequest ? [] : job.checklist), [cleaning, job.fromRequest, job.checklist]);

  const [toast, setToast] = useState<{ text: string; tone: "success" | "error" } | null>(null);
  const showError = useCallback((text: string) => setToast({ text, tone: "error" }), [setToast]);
  const [vendors, setVendors] = useState(initialVendors);
  // Everything typed is one React Hook Form; what stops a save is in
  // src/lib/schemas/field-job.ts (with the photos, passed in below).
  const live: { ctx: FieldJobContext } = {
    ctx: { kind: job.kind, startPhoto: "", completionPhoto: "", uploading: 0, failed: 0, stillOut: null, intent: "progress" },
  };
  const form = useZodForm<FieldJobValues>(fieldJobSchema(() => live.ctx), {
    doneBy: job.doneBy,
    responses: Object.fromEntries(items.map((i) => [i.key, { ...job.responses[i.key] }])),
    remarks: job.remarks,
    diagnosis: job.diagnosis,
    solution: job.solution,
    parts: job.parts,
    vendorId: job.vendorId,
    ticket: job.vendorTicketNo,
    engineer: job.vendorTechName,
    engineerPhone: job.vendorTechPhone,
    visitDate: formatDate(job.vendorServiceOn ?? today),
    cost: job.vendorCost === null ? "" : String(job.vendorCost),
    vendorRemarks: job.vendorRemarks,
  });
  const values = useWatch({ control: form.control }) as FieldJobValues;
  /** A setter for one value, like useState's (a value or an update). */
  function setter<K extends keyof FieldJobValues>(k: K) {
    return (next: FieldJobValues[K] | ((prev: FieldJobValues[K]) => FieldJobValues[K])) => {
      const value = typeof next === "function" ? (next as (prev: FieldJobValues[K]) => FieldJobValues[K])(form.getValues(k as Path<FieldJobValues>) as FieldJobValues[K]) : next;
      form.setValue(k as Path<FieldJobValues>, value as never, { shouldDirty: true });
    };
  }
  const { doneBy, remarks, diagnosis, solution, vendorId, ticket, engineer, engineerPhone, visitDate, cost, vendorRemarks } = values;
  const responses = values.responses as Record<string, Answer>;
  const parts = values.parts as Part[];
  const setDoneBy = setter("doneBy");
  const setResponses = setter("responses") as (next: (prev: Record<string, Answer>) => Record<string, Answer>) => void;
  const setRemarks = setter("remarks");
  const setDiagnosis = setter("diagnosis");
  const setSolution = setter("solution");
  const setParts = setter("parts") as (p: Part[]) => void;
  const setVendorId = setter("vendorId");
  const setTicket = setter("ticket");
  const setEngineer = setter("engineer");
  const setEngineerPhone = setter("engineerPhone");
  const setVisitDate = setter("visitDate");
  const setCost = setter("cost");
  const setVendorRemarks = setter("vendorRemarks");
  const target = useMemo(() => ({ table: "work_orders" as const, recordId: job.id }), [job.id]);
  const photos = usePhotoSlots(
    target,
    {
      start: job.startPhoto,
      completion: job.completionPhoto,
      jobSheet: job.jobSheet,
      ...Object.fromEntries(items.map((i) => [itemKey(i.key), job.responses[i.key]?.photo])),
    },
    showError,
  );
  const [noteFor, setNoteFor] = useState<string | null>(null);
  const [attempt, setAttempt] = useState<SaveIntent | null>(null);
  const [confirming, setConfirming] = useState(false);

  const vendorJob = job.kind === "corrective" && doneBy === "vendor";
  const startUploaded = !!photos.pathOf("start");
  const stillOut = job.repairs.find((r) => r.status === "out");
  const draft = {
    kind: job.kind,
    doneBy,
    startPhoto: photos.pathOf("start"),
    completionPhoto: photos.pathOf("completion"),
    vendorId,
    vendorTicketNo: ticket,
    solution,
    uploading: photos.uploading,
    failed: photos.failed,
    stillOut: stillOut ? `Still out for repair (${stillOut.code}). Record its return first.` : null,
  };
  const problems = attempt ? draftProblems(draft, attempt) : [];
  const err = (f: DraftField) => problems.find((p) => p.field === f)?.message;

  live.ctx = { ...draft, kind: job.kind, intent: attempt ?? "progress" };

  const tryIntent = (intent: SaveIntent) => {
    setAttempt(intent);
    // The schema's rules for this intent (the same as draftProblems).
    const checked = fieldJobSchema(() => ({ ...live.ctx, intent })).safeParse(form.getValues());
    const found = checked.success ? [] : checked.error.issues.map((i) => ({ field: String(i.path[0]) }));
    if (found.length) {
      document.getElementById(`wo-${found[0].field}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    if (intent === "complete") setConfirming(true);
    else save(false);
  };

  const buildPatch = () => {
    const patch: Record<string, unknown> = {
      start_photo: photos.pathOf("start") || null,
      completion_photo: photos.pathOf("completion") || null,
      technician_remarks: remarks.trim(),
    };
    if (items.length) {
      patch.checklist_responses = Object.fromEntries(
        items.map((i) => [i.key, { value: responses[i.key]?.value ?? null, remarks: responses[i.key]?.remarks ?? "", photo: photos.pathOf(itemKey(i.key)) || null }]),
      );
    }
    if (!cleaning) {
      patch.diagnosis = diagnosis.trim();
      patch.solution = solution.trim();
      patch.parts_used = parts;
    }
    if (job.kind === "corrective") {
      patch.done_by = doneBy;
      if (vendorJob) {
        const visit = parseDisplayDate(visitDate);
        Object.assign(patch, {
          vendor_id: vendorId,
          vendor_ticket_no: ticket.trim(),
          vendor_tech_name: engineer.trim(),
          vendor_tech_phone: engineerPhone.trim(),
          vendor_service_on: visit ?? null,
          vendor_remarks: vendorRemarks.trim(),
          vendor_cost: cost.trim() === "" ? "" : String(Math.max(0, Number(cost) || 0)),
          vendor_job_sheet: photos.pathOf("jobSheet") || null,
        });
      }
    }
    return patch;
  };

  // Saved as you go: a moment after each change (and as soon as a photo has
  // uploaded), so nothing is lost if the technician leaves the screen. The
  // first save moves the job to In progress.
  const signature = readOnly ? "" : JSON.stringify(buildPatch());
  const canAutoSave = !readOnly && !saving && draftProblems(draft, "progress").length === 0;
  const [autoState, setAutoState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const latestPatch = useRef(buildPatch);
  const savedSignature = useRef(signature);
  const inProgress = useRef(job.status === "in_progress");
  const inFlight = useRef(false);
  const closing = useRef(false);
  useEffect(() => {
    latestPatch.current = buildPatch;
  });
  const autoSave = useCallback(async () => {
    if (inFlight.current || closing.current) return;
    inFlight.current = true;
    setAutoState("saving");
    try {
      for (;;) {
        const patch = latestPatch.current();
        const sig = JSON.stringify(patch);
        if (sig === savedSignature.current || closing.current) break;
        const r = await saveJob(job.id, patch, false, !inProgress.current);
        if (r.error) {
          setAutoState("error");
          if (!closing.current) setToast({ text: r.error, tone: "error" });
          return;
        }
        inProgress.current = true;
        savedSignature.current = sig;
      }
      setAutoState("saved");
    } catch {
      setAutoState("error");
    } finally {
      inFlight.current = false;
    }
  }, [job.id]);
  useEffect(() => {
    if (!canAutoSave || signature === savedSignature.current) return;
    const timer = setTimeout(() => void autoSave(), 1200);
    return () => clearTimeout(timer);
  }, [signature, canAutoSave, autoSave]);
  useEffect(() => {
    const retry = () => void autoSave();
    window.addEventListener("online", retry);
    return () => window.removeEventListener("online", retry);
  }, [autoSave]);

  const save = (complete: boolean) => {
    const patch = buildPatch();
    closing.current = true;
    setConfirming(false);
    startSaving(async () => {
      const r = await saveJob(job.id, patch, complete);
      if (r.error) closing.current = false;
      if (r.error) return setToast({ text: r.error, tone: "error" });
      router.push(`${backHref}?done=${encodeURIComponent(complete && cleaning && job.room ? `${job.room.name} is done.` : (r.success ?? "Saved."))}`);
    });
  };

  const due = jobDateText(job, today);
  const dueFact = finished
    ? { label: job.status === "completed" ? "Completed" : "Cancelled", value: job.completedOn ? formatDate(job.completedOn) : undefined }
    : { label: "Due", value: due.text.replace(/^Due /, "").split(" · ")[0], tone: due.overdue ? ("danger" as const) : undefined };
  const done = items.filter((i) => answered(i, responses[i.key])).length;
  const percent = items.length ? Math.round((done / items.length) * 100) : 0;
  const vendor = vendors.find((v) => v.id === vendorId);

  const photoSlot = (key: string, label: string, opts: { required?: boolean; note?: string } = {}) =>
    readOnly ? (
      <PhotoView label={label} path={photos.pathOf(key)} />
    ) : (
      <PhotoCapture label={label} state={photos.stateOf(key)} required={opts.required} note={opts.note} onTake={() => photos.take(key)} onRetry={() => photos.retry(key)} />
    );
  const textArea = (label: string, value: string, set: (v: string) => void, placeholder: string, required?: boolean, error?: string) =>
    readOnly ? <Fact label={label} value={value} /> : <TextAreaField label={label} required={required} rows={3} maxLength={2000} value={value} onChange={(e) => set(e.target.value)} placeholder={placeholder} error={error} />;

  const checklistStep = (title: string) => (
    <Step icon={ClipboardList} title={title} aside={items.length ? <span className="text-[15px] font-semibold text-text-2 tabular-nums">{done} of {items.length}</span> : undefined}>
      {items.length ? (
        <>
          <div role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} aria-label="Checklist progress" className="h-2 rounded-full bg-sunken">
            <div className="h-2 rounded-full bg-success transition-[width]" style={{ width: `${percent}%` }} />
          </div>
          {preventive && !readOnly && !startUploaded ? (
            <p className="m-0 flex items-center gap-1.5 rounded-lg bg-sunken px-3 py-2.5 text-[15px] text-text-2">
              <Lock className="h-4 w-4 shrink-0" strokeWidth={2} aria-hidden />
              Take the on-site photo above to unlock the checklist.
            </p>
          ) : null}
          <div>
            {items.map((item) => {
              const r = responses[item.key] ?? {};
              const key = itemKey(item.key);
              const off = readOnly || (preventive && !startUploaded);
              const set = (patch: Answer) => setResponses((prev) => ({ ...prev, [item.key]: { ...prev[item.key], ...patch } }));
              const st = photos.stateOf(key);
              const photo = st.status === "empty" ? undefined : { url: st.previewUrl, status: st.status, onRetry: () => photos.retry(key) };
              return item.response === "checkbox" ? (
                <ChecklistRow
                  key={item.key}
                  label={`${item.text}${item.mandatory ? " *" : ""}`}
                  done={r.value === true}
                  disabled={off}
                  onToggle={() => set({ value: !(r.value === true) })}
                  note={r.remarks || undefined}
                  photo={photo}
                  onNote={off ? undefined : () => setNoteFor(item.key)}
                  onPhoto={off ? undefined : () => photos.take(key)}
                />
              ) : (
                <AnswerRow key={item.key} item={item} value={r.value} disabled={off} onChange={(value) => set({ value })} note={r.remarks} onNote={off ? undefined : () => setNoteFor(item.key)} onPhoto={off ? undefined : () => photos.take(key)} photoState={photo?.status} />
              );
            })}
          </div>
        </>
      ) : (
        <p className="m-0 text-[15px] text-text-2">This job has no checklist. Write what you did under Finish.</p>
      )}
    </Step>
  );

  return (
    <>
      {photos.input}
      <ScreenHeader kicker={`${number} · ${JOB_KIND[job.kind]}`} title={job.title || job.asset?.name || "Job"} backHref={backHref} />
      <main className="flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto p-4 [&>*]:shrink-0">
        <AssetSummary
          kind={JOB_KIND[job.kind]}
          name={cleaning ? (job.room?.name ?? "Room") : (job.asset?.name ?? "Room equipment")}
          code={cleaning ? job.room?.code : job.asset?.code}
          place={cleaning ? [job.room?.building, floorText(job.room?.floor)].filter(Boolean).join(" · ") : job.place}
          pills={
            <>
              <PriorityPill value={job.priority} />
              <WorkStatusPill value={job.status} />
              {due.overdue ? <WorkStatusPill value="overdue" /> : null}
              {vendorJob ? <WithVendorTag /> : null}
            </>
          }
          facts={
            cleaning
              ? [dueFact, job.fromRequest ? { label: "From", value: job.request?.code ?? "A request" } : { label: "Checklist", value: `${items.length} steps` }]
              : preventive
                ? [dueFact, { label: "Schedule", value: job.repeats ? `${REPEAT_LABEL[job.repeats]} service` : null }, { label: "Last serviced", value: job.asset?.lastServicedOn ? formatDate(job.asset.lastServicedOn) : null }, { label: "Model", value: job.asset?.model }]
                : [dueFact, { label: "Model", value: job.asset?.model }, { label: "Last serviced", value: job.asset?.lastServicedOn ? formatDate(job.asset.lastServicedOn) : null }]
          }
        />

        {finished ? (
          <Card className="flex-row items-center gap-3 border-success-tint bg-success-tint">
            <CircleCheck className="h-6 w-6 shrink-0 text-success" strokeWidth={2.25} aria-hidden />
            <p className="m-0 text-base font-semibold text-success">
              {job.status === "completed" ? `Completed${job.completedOn ? ` on ${formatDate(job.completedOn)}` : ""}. This record can't be changed.` : "This job was cancelled."}
            </p>
          </Card>
        ) : lock ? (
          <Card className="flex-row items-start gap-3 border-warning-tint bg-warning-tint">
            <Lock className="mt-0.5 h-6 w-6 shrink-0 text-warning-ink" strokeWidth={2.25} aria-hidden />
            <div>
              <p className="m-0 text-base font-semibold text-warning-ink">Can start from {formatDate(lock)}</p>
              <p className="m-0 text-[15px] text-warning-ink">Preventive work opens a set time before it&apos;s due. Until then you can look, not save.</p>
            </div>
          </Card>
        ) : null}

        {job.request ? (
          <ReportedIssue
            ticket={job.request.code}
            text={job.request.text}
            who={job.request.who}
            when={`Raised ${formatDate(job.request.createdAt, timeZone)} · fix by ${formatDate(job.request.dueAt, timeZone)}`}
            photos={job.request.photos}
          />
        ) : null}
        <OfficeNotes scope={job.request ? undefined : job.issueLogged} instructions={job.instructions} />

        {cleaning ? (
          <>
            <Step id="wo-startPhoto" icon={Camera} title="1. Before cleaning">
              {photoSlot("start", "Before cleaning photo")}
            </Step>
            {items.length ? checklistStep("2. Checklist") : null}
            <Step id="wo-completionPhoto" icon={Sparkles} title={items.length ? "3. After cleaning" : "2. After cleaning"}>
              {photoSlot("completion", "After cleaning photo", { required: true })}
              <StepError>{err("completionPhoto")}</StepError>
              {textArea(job.fromRequest ? "What was done" : "Notes", remarks, setRemarks, job.fromRequest ? "e.g. Mopped and dried the floor, put up a wet-floor sign" : "Anything to report: damage, missing supplies, a leak")}
            </Step>
          </>
        ) : preventive ? (
          <>
            <Step id="wo-startPhoto" icon={Camera} title="1. Start on site">
              {photoSlot("start", "Photo with the asset on site", { required: true, note: "Needed before you can begin servicing" })}
              <StepError>{err("startPhoto")}</StepError>
            </Step>
            {checklistStep("2. Checklist")}
            <Step icon={Package} title="3. Parts used">
              <PartsList parts={parts} onChange={setParts} readOnly={readOnly} />
            </Step>
            <Step id="wo-completionPhoto" icon={Flag} title="4. Finish">
              {textArea("Completion notes", remarks, setRemarks, "What was serviced, readings taken, anything to watch")}
              {photoSlot("completion", "Completion proof photo", { required: true, note: "Needed to complete the job" })}
              <StepError>{err("completionPhoto")}</StepError>
            </Step>
          </>
        ) : (
          <>
            {readOnly ? (
              <Card className="gap-1">
                <span className="text-sm text-text-2">Who fixed it</span>
                <span className="text-[17px] font-semibold">{doneBy === "vendor" ? `Vendor · ${vendor?.name ?? "—"}` : "In-house"}</span>
              </Card>
            ) : (
              <Card className="gap-3">
                <h2 className="m-0 text-lg font-bold">Who is fixing it?</h2>
                <SegmentedControl
                  label="Who is fixing it"
                  value={doneBy}
                  onChange={setDoneBy}
                  options={[
                    { value: "in_house", label: "In-house", icon: Wrench },
                    { value: "vendor", label: "Vendor", icon: Truck },
                  ]}
                />
              </Card>
            )}

            {vendorJob ? (
              <Step id="wo-vendorId" icon={Truck} title="Vendor">
                {readOnly ? null : (
                  <VendorPicker
                    vendors={vendors}
                    value={vendorId}
                    canAdd={canAddVendor}
                    error={err("vendorId")}
                    onChange={(id, added) => {
                      if (added) setVendors((v) => [...v, added].sort((a, b) => a.name.localeCompare(b.name)));
                      setVendorId(id);
                    }}
                  />
                )}
                {vendor ? (
                  <div className="flex flex-col gap-2.5 rounded-xl bg-sunken p-3">
                    <span className="text-[17px] font-semibold">{vendor.name}</span>
                    {vendor.phone ? (
                      <a
                        href={`tel:${vendor.phone.replace(/\s+/g, "")}`}
                        className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border-[1.5px] border-border-strong bg-surface px-4 text-[17px] font-semibold text-text no-underline hover:bg-sunken"
                      >
                        <Phone className="h-5 w-5" strokeWidth={2.25} aria-hidden />
                        Call vendor
                      </a>
                    ) : null}
                  </div>
                ) : null}
                {readOnly ? (
                  <>
                    <Fact label="Vendor's job no." value={ticket} />
                    <Fact label="Visit date" value={visitDate} />
                    <Fact label="Engineer" value={[engineer, engineerPhone].filter(Boolean).join(" · ")} />
                    <Fact label="Vendor cost" value={cost ? money(Number(cost)) : ""} />
                    <Fact label="Remarks / parts replaced" value={vendorRemarks} />
                  </>
                ) : (
                  <>
                    <div id="wo-vendorTicketNo" className="scroll-mt-4">
                      <TextField label="Vendor's job no." maxLength={60} value={ticket} onChange={(e) => setTicket(e.target.value)} placeholder="e.g. VND-JOB-8841" hint="Needed to complete the job." error={err("vendorTicketNo")} />
                    </div>
                    <DateField label="Visit date" value={visitDate} onChange={setVisitDate} />
                    <div className="grid grid-cols-2 gap-3">
                      <TextField label="Engineer name" maxLength={120} value={engineer} onChange={(e) => setEngineer(e.target.value)} />
                      <TextField label="Engineer phone" type="tel" inputMode="tel" maxLength={30} value={engineerPhone} onChange={(e) => setEngineerPhone(e.target.value)} />
                    </div>
                    <TextField label={`Vendor cost (${symbol})`} inputMode="decimal" value={cost} onChange={(e) => setCost(e.target.value)} placeholder="0" hint={`Work covered by an AMC is ${symbol} 0.`} />
                    <TextAreaField label="Remarks / parts replaced" rows={3} maxLength={1000} value={vendorRemarks} onChange={(e) => setVendorRemarks(e.target.value)} placeholder="Vendor's diagnosis, parts they supplied, warranty" />
                  </>
                )}
                {photoSlot("jobSheet", "Vendor's job sheet")}
              </Step>
            ) : (
              <Step id="wo-startPhoto" icon={Camera} title="Start on site">
                {photoSlot("start", "Photo with the asset on site", { required: true, note: "Needed to complete the job" })}
                <StepError>{err("startPhoto")}</StepError>
              </Step>
            )}

            <div id="wo-outsideRepair" className="scroll-mt-4">
              <RepairCard jobId={job.id} repairs={job.repairs} vendors={vendors} readOnly={readOnly} today={today} onToast={(text, tone = "success") => setToast({ text, tone })} />
              <StepError>{err("outsideRepair")}</StepError>
            </div>

            {items.length ? checklistStep("Checklist") : null}

            <Step id="wo-completionPhoto" icon={CircleCheck} title="Resolution">
              {textArea("Problem found", diagnosis, setDiagnosis, "e.g. Capacitor blown, drain line blocked")}
              <div id="wo-solution" className="scroll-mt-4">
                {textArea("Solution taken", solution, setSolution, "What was repaired, replaced or adjusted", true, err("solution"))}
              </div>
              <div className="flex flex-col gap-2">
                <span className="text-[15px] font-semibold">Parts used</span>
                <PartsList parts={parts} onChange={setParts} readOnly={readOnly} />
              </div>
              {photoSlot("completion", "After repair", vendorJob ? {} : { required: true, note: "Needed to complete the job" })}
              <StepError>{err("completionPhoto")}</StepError>
            </Step>
          </>
        )}
        <div id="wo-photos" />
      </main>

      {!readOnly ? (
        <StickyActionBar>
          {problems.length ? (
            <p role="alert" className="m-0 text-[15px] font-medium text-danger">
              {problems.length === 1 ? problems[0].message : `${problems.length} things to fix first, shown in red above.`}
            </p>
          ) : autoState !== "idle" ? (
            <p aria-live="polite" className={cn("m-0 text-sm", autoState === "error" ? "font-medium text-danger" : "text-text-2")}>
              {autoState === "saving" ? "Saving…" : autoState === "saved" ? "Your work so far is saved." : "Not saved yet. It will try again when you have signal."}
            </p>
          ) : null}
          <Button icon={CheckCheck} loading={saving} onClick={() => tryIntent("complete")}>
            {cleaning ? "Complete sanitisation" : "Complete & close"}
          </Button>
          <Button variant="secondary" size="md" icon={Save} disabled={saving} onClick={() => tryIntent("progress")}>
            Save as in progress
          </Button>
        </StickyActionBar>
      ) : null}

      {toast ? (
        <div className="pointer-events-none absolute inset-x-3 bottom-[calc(150px+env(safe-area-inset-bottom))] z-40">
          <div className="pointer-events-auto">
            <Toast tone={toast.tone} onDismiss={() => setToast(null)}>
              {toast.text}
            </Toast>
          </div>
        </div>
      ) : null}

      {noteFor ? (
        <NoteSheet
          step={items.find((i) => i.key === noteFor)?.text ?? ""}
          value={responses[noteFor]?.remarks ?? ""}
          onClose={() => setNoteFor(null)}
          onSave={(text) => {
            setResponses((prev) => ({ ...prev, [noteFor]: { ...prev[noteFor], remarks: text } }));
            setNoteFor(null);
          }}
        />
      ) : null}

      {confirming ? (
        <ConfirmSheet
          title={cleaning ? `Mark ${job.room?.name ?? "this room"} as done?` : `Complete ${number}?`}
          body={`It moves to Completed and can't be changed after this.${items.length - done ? ` ${items.length - done} checklist ${items.length - done === 1 ? "step is" : "steps are"} not done.` : ""}`}
          icon={CheckCheck}
          confirmLabel={cleaning ? "Complete sanitisation" : "Complete & close"}
          busy={saving}
          onConfirm={() => save(true)}
          onCancel={() => setConfirming(false)}
        />
      ) : null}
    </>
  );
}

function answered(item: ChecklistItem, a: Answer | undefined): boolean {
  if (!a || a.value === undefined || a.value === null || a.value === "") return false;
  return item.response === "checkbox" ? a.value === true : true;
}

/** A step answered with Pass/Fail, Yes/No, a number or words. */
function AnswerRow({
  item,
  value,
  onChange,
  disabled,
  note,
  onNote,
  onPhoto,
  photoState,
}: {
  item: ChecklistItem;
  value: Answer["value"];
  onChange: (v: string) => void;
  disabled: boolean;
  note?: string;
  onNote?: () => void;
  onPhoto?: () => void;
  photoState?: string;
}) {
  const choices = item.response === "pass_fail" ? (["pass", "fail"] as const) : item.response === "yes_no" ? (["yes", "no"] as const) : null;
  return (
    <div className="flex flex-col gap-2 border-b border-border py-2.5 last:border-b-0">
      <span className="text-[17px] leading-snug">
        {item.text}
        {item.mandatory ? <span className="text-danger"> *</span> : null}
      </span>
      {item.instructions ? <span className="text-sm text-text-2">{item.instructions}</span> : null}
      {choices ? (
        <div className="flex gap-2">
          {choices.map((c) => (
            <button
              key={c}
              type="button"
              aria-pressed={value === c}
              disabled={disabled}
              onClick={() => onChange(c)}
              className={cn(
                "min-h-12 flex-1 rounded-xl border-2 text-base font-bold uppercase disabled:opacity-60",
                value === c ? (c === "fail" || c === "no" ? "border-danger bg-danger text-white" : "border-success bg-success text-white") : "border-border-strong bg-surface text-text",
              )}
            >
              {c}
            </button>
          ))}
        </div>
      ) : (
        <TextField
          label={item.response === "numeric" ? `Reading${item.unit ? ` (${item.unit})` : ""}` : "Answer"}
          inputMode={item.response === "numeric" ? "decimal" : undefined}
          maxLength={item.response === "numeric" ? 14 : 500}
          disabled={disabled}
          value={typeof value === "string" ? value : ""}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
      {note ? <span className="rounded-lg bg-sunken px-2.5 py-2 text-[15px] text-text-2">{note}</span> : null}
      {onNote || onPhoto ? (
        <div className="flex gap-1">
          {onNote ? <Button variant="secondary" size="md" block={false} onClick={onNote}>{note ? "Edit note" : "Note"}</Button> : null}
          {onPhoto ? (
            <Button variant="secondary" size="md" block={false} icon={Camera} onClick={onPhoto}>
              {photoState === "uploading" ? "Uploading…" : photoState === "failed" ? "Retry photo" : photoState ? "Retake" : item.photo_required ? "Photo (required)" : "Photo"}
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
