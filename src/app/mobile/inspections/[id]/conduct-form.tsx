"use client";

import { useRouter } from "next/navigation";
import { useCallback, useMemo, useState, useTransition } from "react";
import { Camera, CircleCheck, ClipboardCheck, Flag, Lock, Send, Save } from "lucide-react";
import {
  Button,
  Card,
  CheckpointCard,
  ConfirmSheet,
  PhotoCapture,
  ResultPill,
  ScreenHeader,
  StickyActionBar,
  TextAreaField,
  Toast,
  WorkStatusPill,
} from "@/components/field";
import { usePhotoSlots } from "@/components/field/use-photo-slots";
import { useWatch } from "react-hook-form";
import { useZodForm } from "@/components/form/use-zod-form";
import { fieldInspectionSchema, type FieldInspectionContext, type FieldInspectionValues } from "@/lib/schemas/field";
import { formatDate } from "@/lib/dates";
import { inspectionLock, inspectionProblems, type CheckpointAnswer } from "@/lib/field-inspections";
import { jobDateText } from "@/lib/field-jobs";
import type { Answers, Checkpoint, InspectionResult, InspectionStatus } from "@/lib/inspections";
import type { RepeatInterval } from "@/lib/templates";
import { REPEAT_LABEL } from "@/lib/templates";
import { cn } from "cn";
import { AssetSummary, OfficeNotes, PhotoView, Step, StepError } from "../../jobs/[id]/sections";
import { saveInspection } from "../actions";

type Data = {
  id: string;
  code: string;
  title: string;
  status: InspectionStatus;
  result: InspectionResult | null;
  dueOn: string;
  repeats: RepeatInterval | null;
  completedOn: string | null;
  instructions: string | null;
  remarks: string;
  checklist: Checkpoint[];
  answers: Answers;
  startPhoto: string | null;
  endPhoto: string | null;
  assetName: string | null;
  assetCode: string | null;
  model: string | null;
  place: string;
  hasCorrectiveJob: boolean;
};

const key = (k: string) => `cp:${k}`;

export function ConductForm({ inspection: i, today, backHref }: { inspection: Data; today: string; backHref: string }) {
  const router = useRouter();
  const [saving, start] = useTransition();
  const finished = i.status === "completed" || i.status === "cancelled";
  const lock = inspectionLock(i, today);
  const readOnly = finished || !!lock;
  const [toast, setToast] = useState<string | null>(null);
  const onInvalid = useCallback((t: string) => setToast(t), [setToast]);
  // The answers and remarks are one React Hook Form; what stops a submit is
  // in src/lib/schemas/field.ts (with the photos, passed in below).
  const live: { ctx: FieldInspectionContext } = { ctx: { items: i.checklist, photos: {}, startPhoto: false, endPhoto: false, uploading: 0, failed: 0 } };
  const form = useZodForm<FieldInspectionValues>(fieldInspectionSchema(() => live.ctx), {
    answers: Object.fromEntries(i.checklist.map((c) => [c.key, { value: i.answers[c.key]?.value as CheckpointAnswer["value"], remarks: i.answers[c.key]?.remarks ?? "" }])),
    remarks: i.remarks,
  });
  const answers = (useWatch({ control: form.control, name: "answers" }) ?? {}) as Record<string, CheckpointAnswer>;
  const remarks = useWatch({ control: form.control, name: "remarks" }) ?? "";
  const setRemarks = (v: string) => form.setValue("remarks", v, { shouldDirty: true });
  const setAnswers = (next: (prev: Record<string, CheckpointAnswer>) => Record<string, CheckpointAnswer>) =>
    form.setValue("answers", next(form.getValues("answers") as Record<string, CheckpointAnswer>), { shouldDirty: true });
  const target = useMemo(() => ({ table: "inspections" as const, recordId: i.id }), [i.id]);
  const photos = usePhotoSlots(
    target,
    { start: i.startPhoto, end: i.endPhoto, ...Object.fromEntries(i.checklist.map((c) => [key(c.key), i.answers[c.key]?.photo])) },
    onInvalid,
  );
  const [attempt, setAttempt] = useState(false);
  const [confirming, setConfirming] = useState(false);

  const draft = {
    items: i.checklist,
    answers,
    photos: Object.fromEntries(i.checklist.map((c) => [c.key, Boolean(photos.pathOf(key(c.key)))])),
    startPhoto: Boolean(photos.pathOf("start")),
    endPhoto: Boolean(photos.pathOf("end")),
    uploading: photos.uploading,
    failed: photos.failed,
  };
  const problems = attempt ? inspectionProblems(draft) : [];
  const err = (f: string) => problems.find((p) => p.field === f)?.message;
  const answered = i.checklist.filter((c) => answers[c.key]?.value).length;
  const fails = i.checklist.filter((c) => answers[c.key]?.value === "fail").length;

  const patch = () => ({
    start_photo: photos.pathOf("start") || null,
    end_photo: photos.pathOf("end") || null,
    remarks: remarks.trim(),
    responses: Object.fromEntries(
      i.checklist.map((c) => [c.key, { value: answers[c.key]?.value ?? null, remarks: answers[c.key]?.remarks ?? "", photo: photos.pathOf(key(c.key)) || null }]),
    ),
  });
  const save = (complete: boolean) => {
    setConfirming(false);
    start(async () => {
      const r = await saveInspection(i.id, patch(), complete);
      if (r.error) return setToast(r.error);
      router.push(`${backHref}?done=${encodeURIComponent(r.success ?? "Saved.")}`);
    });
  };
  live.ctx = { items: draft.items, photos: draft.photos, startPhoto: draft.startPhoto, endPhoto: draft.endPhoto, uploading: draft.uploading, failed: draft.failed };
  const trySubmit = () => {
    setAttempt(true);
    // The schema's rules (the same as inspectionProblems).
    const checked = fieldInspectionSchema(() => live.ctx).safeParse(form.getValues());
    const found = checked.success ? [] : checked.error.issues.map((x) => ({ field: String(x.path[0]) }));
    if (found.length) {
      document.getElementById(`insp-${found[0].field}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    setConfirming(true);
  };
  const set = (k: string, patchA: CheckpointAnswer) => setAnswers((prev) => ({ ...prev, [k]: { ...prev[k], ...patchA } }));
  const due = finished ? { text: `Done ${formatDate(i.completedOn ?? i.dueOn)}`, overdue: false } : jobDateText(i, today);

  return (
    <>
      {photos.input}
      <ScreenHeader kicker={`${i.code} · Inspection`} title={i.title} backHref={backHref} />
      <main className="flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto p-4 [&>*]:shrink-0">
        <AssetSummary
          kind="Inspection"
          name={i.assetName ?? i.title}
          code={i.assetCode}
          place={i.place}
          pills={
            <>
              {finished && i.result ? <ResultPill value={i.result} /> : <WorkStatusPill value={i.status} />}
              {due.overdue ? <WorkStatusPill value="overdue" /> : null}
            </>
          }
          facts={[
            { label: finished ? "Completed" : "Due", value: due.text.replace(/^(Due|Done) /, "").split(" · ")[0], tone: due.overdue ? "danger" : undefined },
            { label: "Schedule", value: i.repeats ? REPEAT_LABEL[i.repeats] : "One-off" },
            { label: "Checkpoints", value: String(i.checklist.length) },
            { label: "Model", value: i.model },
          ]}
        />

        {finished ? (
          <Card className={cn("flex-row items-center gap-3", i.result === "fail" ? "border-danger-tint bg-danger-tint" : "border-success-tint bg-success-tint")}>
            <CircleCheck className={cn("h-6 w-6 shrink-0", i.result === "fail" ? "text-danger" : "text-success")} strokeWidth={2.25} aria-hidden />
            <p className={cn("m-0 text-base font-semibold", i.result === "fail" ? "text-danger" : "text-success")}>
              {i.status === "cancelled"
                ? "This inspection was cancelled."
                : `Submitted${i.completedOn ? ` on ${formatDate(i.completedOn)}` : ""}.${i.result === "fail" && i.hasCorrectiveJob ? " A corrective job was made for what failed." : ""} This report can't be changed.`}
            </p>
          </Card>
        ) : lock ? (
          <Card className="flex-row items-start gap-3 border-warning-tint bg-warning-tint">
            <Lock className="mt-0.5 h-6 w-6 shrink-0 text-warning-ink" strokeWidth={2.25} aria-hidden />
            <p className="m-0 text-base font-semibold text-warning-ink">Can start from {formatDate(lock)}. Until then you can look, not save.</p>
          </Card>
        ) : null}

        <OfficeNotes instructions={i.instructions} />

        <Step id="insp-start" icon={Camera} title="1. At the asset">
          {readOnly ? (
            <PhotoView label="Photo at the start" path={photos.pathOf("start")} />
          ) : (
            <PhotoCapture label="Photo at the asset" required note="Needed to submit" state={photos.stateOf("start")} onTake={() => photos.take("start")} onRetry={() => photos.retry("start")} />
          )}
          <StepError>{err("start")}</StepError>
        </Step>

        <Step icon={ClipboardCheck} title="2. Checkpoints" aside={<span className="text-[15px] font-semibold text-text-2 tabular-nums">{answered} of {i.checklist.length}</span>}>
          <div className="flex flex-col gap-3">
            {i.checklist.map((c, n) => {
              const a = answers[c.key] ?? {};
              const pk = key(c.key);
              return (
                <div key={c.key} id={`insp-${c.key}`} className="scroll-mt-4">
                  <CheckpointCard
                    number={n + 1}
                    label={`${c.text}${c.mandatory ? " *" : ""}`}
                    photoRequired={c.photoRequired}
                    result={a.value === "pass" ? "Pass" : a.value === "fail" ? "Fail" : null}
                    onResult={(r) => set(c.key, { value: r === "Pass" ? "pass" : "fail" })}
                    disabled={readOnly}
                  >
                    {c.instructions ? <p className="m-0 text-sm text-text-2">{c.instructions}</p> : null}
                    {!readOnly ? (
                      <button
                        type="button"
                        aria-pressed={a.value === "na"}
                        onClick={() => set(c.key, { value: a.value === "na" ? undefined : "na" })}
                        className={cn("min-h-11 self-start rounded-[10px] px-3 text-[15px] font-semibold", a.value === "na" ? "bg-text text-bg" : "text-primary hover:bg-primary-weak")}
                      >
                        {a.value === "na" ? "Not applicable ✓" : "Not applicable"}
                      </button>
                    ) : a.value === "na" ? (
                      <span className="text-[15px] font-semibold text-text-2">Not applicable</span>
                    ) : null}
                    {a.value === "fail" || (readOnly && a.remarks) ? (
                      readOnly ? (
                        <p className="m-0 text-[15px] text-danger">{a.remarks}</p>
                      ) : (
                        <TextAreaField label="What is wrong" required rows={2} maxLength={500} value={a.remarks ?? ""} onChange={(e) => set(c.key, { remarks: e.target.value })} placeholder="e.g. Needle in the red zone" />
                      )
                    ) : null}
                    {readOnly ? (
                      photos.pathOf(pk) ? <PhotoView label="Checkpoint photo" path={photos.pathOf(pk)} /> : null
                    ) : c.photoRequired || photos.stateOf(pk).status !== "empty" ? (
                      <PhotoCapture label="Checkpoint photo" required={c.photoRequired} state={photos.stateOf(pk)} onTake={() => photos.take(pk)} onRetry={() => photos.retry(pk)} />
                    ) : (
                      <button type="button" onClick={() => photos.take(pk)} className="flex min-h-11 items-center gap-1.5 self-start rounded-[10px] px-2.5 text-[15px] font-semibold text-primary hover:bg-primary-weak">
                        <Camera className="h-4 w-4" strokeWidth={2} aria-hidden />
                        Add a photo
                      </button>
                    )}
                    <StepError>{err(c.key)}</StepError>
                  </CheckpointCard>
                </div>
              );
            })}
          </div>
        </Step>

        <Step id="insp-end" icon={Flag} title="3. Finish">
          {readOnly ? (
            <div className="flex flex-col gap-0.5">
              <span className="text-[15px] font-semibold">Remarks</span>
              <p className="m-0 text-[17px] whitespace-pre-line text-text-2">{remarks.trim() || "—"}</p>
            </div>
          ) : (
            <TextAreaField label="Remarks" rows={3} maxLength={2000} value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="Anything the office should know" />
          )}
          {readOnly ? (
            <PhotoView label="Photo at the end" path={photos.pathOf("end")} />
          ) : (
            <PhotoCapture label="Photo at the end" required note="Needed to submit" state={photos.stateOf("end")} onTake={() => photos.take("end")} onRetry={() => photos.retry("end")} />
          )}
          <StepError>{err("end")}</StepError>
        </Step>
        <div id="insp-photos" />
      </main>

      {!readOnly ? (
        <StickyActionBar>
          {problems.length ? (
            <p role="alert" className="m-0 text-[15px] font-medium text-danger">
              {problems.length === 1 ? problems[0].message : `${problems.length} things to fix first, shown in red above.`}
            </p>
          ) : null}
          <Button icon={Send} loading={saving} onClick={trySubmit}>
            Submit inspection
          </Button>
          <Button variant="secondary" size="md" icon={Save} disabled={saving} onClick={() => save(false)}>
            Save for later
          </Button>
        </StickyActionBar>
      ) : null}

      {toast ? (
        <div className="pointer-events-none absolute inset-x-3 bottom-[calc(150px+env(safe-area-inset-bottom))] z-40">
          <div className="pointer-events-auto">
            <Toast tone="error" onDismiss={() => setToast(null)}>
              {toast}
            </Toast>
          </div>
        </div>
      ) : null}

      {confirming ? (
        <ConfirmSheet
          title={`Submit ${i.code}?`}
          body={fails ? `${fails} ${fails === 1 ? "checkpoint" : "checkpoints"} failed. A corrective job will be made for the maintenance team. The report can't be changed after this.` : "The report can't be changed after this."}
          icon={Send}
          tone={fails ? "destructive" : "primary"}
          confirmLabel="Submit inspection"
          busy={saving}
          onConfirm={() => save(true)}
          onCancel={() => setConfirming(false)}
        />
      ) : null}
    </>
  );
}
