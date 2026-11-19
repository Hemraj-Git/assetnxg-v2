"use client";

import { useMemo, useState, useTransition } from "react";
import { CalendarClock, PackageCheck, Truck } from "lucide-react";
import { BottomSheet, Button, Card, CardTitle, PhotoCapture, SegmentedControl, SelectField, TextAreaField, TextButton, TextField, Timeline } from "@/components/field";
import { usePhotoSlots } from "@/components/field/use-photo-slots";
import { addDays, formatDate } from "@/lib/dates";
import { expectedBackText } from "@/lib/field-jobs";
import { formatAmount } from "@/lib/money";
import { OUTCOME_LABEL, type RepairOutcome } from "@/lib/outside-repairs";
import { cn } from "cn";
import { sendOutFromJob, updateRepairFromJob } from "../actions";
import { StepError, type VendorOption } from "./sections";

export type RepairItem = {
  id: string;
  code: string;
  what: string;
  fault: string | null;
  sentBy: "technician" | "vendor";
  vendor: string;
  sentOn: string;
  expectedBackOn: string;
  estimate: number | null;
  status: "out" | "returned";
  returnedOn: string | null;
  outcome: RepairOutcome | null;
  actual: number | null;
  remarks: string | null;
};

const inr = (n: number | null) => (n === null ? "" : `₹ ${formatAmount(n)}`);

// Parts, or the whole asset, sent to an outside workshop during a job (v1
// OutsideRepairCard): sent out, at the workshop, received back. The job
// can't be closed until everything sent out has come back.
export function RepairCard({
  jobId,
  repairs,
  vendors,
  readOnly,
  today,
  onToast,
}: {
  jobId: string;
  repairs: RepairItem[];
  vendors: VendorOption[];
  readOnly: boolean;
  today: string;
  onToast: (text: string, tone?: "success" | "error") => void;
}) {
  const [sheet, setSheet] = useState<{ kind: "send" } | { kind: "return" | "etd"; repair: RepairItem } | null>(null);
  return (
    <Card>
      <CardTitle icon={Truck}>Outside repair</CardTitle>
      {repairs.length === 0 ? (
        <p className="m-0 text-[15px] leading-relaxed text-text-2">Nothing has been sent off site for this job. Use this when a part, or the whole asset, has to go to a workshop.</p>
      ) : (
        repairs.map((r) => {
          const out = r.status === "out";
          const back = expectedBackText(r.expectedBackOn, today);
          return (
            <div key={r.id} className="flex flex-col gap-2 rounded-xl border border-border p-3">
              <Timeline
                label={`${r.what}, ${r.code}`}
                steps={[
                  {
                    title: `Sent out · ${r.what}`,
                    state: "done",
                    detail: (
                      <>
                        {formatDate(r.sentOn)} · {r.sentBy === "vendor" ? "collected by the vendor" : "taken by the technician"} · to {r.vendor}
                        {r.fault ? <span className="block">Fault: {r.fault}</span> : null}
                        {r.estimate !== null ? <span className="block">Estimate {inr(r.estimate)}</span> : null}
                      </>
                    ),
                  },
                  {
                    title: "At vendor workshop",
                    state: out ? "current" : "done",
                    detail: out ? <span className={cn(back.late && "font-semibold text-danger")}>{back.text}</span> : undefined,
                    action:
                      out && !readOnly ? (
                        <TextButton onClick={() => setSheet({ kind: "etd", repair: r })}>
                          <CalendarClock className="h-4 w-4" strokeWidth={2} aria-hidden />
                          Change expected date
                        </TextButton>
                      ) : undefined,
                  },
                  {
                    title: "Received back",
                    state: out ? "upcoming" : "done",
                    detail: out ? (
                      "Mark when it is back on site"
                    ) : (
                      <>
                        {formatDate(r.returnedOn)} · <b className={r.outcome === "not_repairable" ? "text-danger" : "text-success"}>{r.outcome ? OUTCOME_LABEL[r.outcome] : ""}</b>
                        {r.actual !== null ? ` · ${inr(r.actual)}` : ""}
                        {r.remarks ? <span className="block">{r.remarks}</span> : null}
                      </>
                    ),
                    action:
                      out && !readOnly ? (
                        <Button size="md" variant="secondary" block={false} icon={PackageCheck} onClick={() => setSheet({ kind: "return", repair: r })}>
                          Mark received back
                        </Button>
                      ) : undefined,
                  },
                ]}
              />
              <span className="font-mono text-[13px] text-text-3">{r.code}</span>
            </div>
          );
        })
      )}
      {!readOnly ? (
        <Button variant="secondary" icon={Truck} onClick={() => setSheet({ kind: "send" })}>
          Send a part or the asset out
        </Button>
      ) : null}

      {sheet?.kind === "send" ? <SendSheet jobId={jobId} vendors={vendors} today={today} onClose={() => setSheet(null)} onDone={(t) => { setSheet(null); onToast(t); }} onError={(t) => onToast(t, "error")} /> : null}
      {sheet?.kind === "return" ? <ReturnSheet jobId={jobId} repair={sheet.repair} today={today} onClose={() => setSheet(null)} onDone={(t) => { setSheet(null); onToast(t); }} onError={(t) => onToast(t, "error")} /> : null}
      {sheet?.kind === "etd" ? <EtdSheet repair={sheet.repair} onClose={() => setSheet(null)} onDone={(t) => { setSheet(null); onToast(t); }} /> : null}
    </Card>
  );
}

function SendSheet({ jobId, vendors, today, onClose, onDone, onError }: { jobId: string; vendors: VendorOption[]; today: string; onClose: () => void; onDone: (t: string) => void; onError: (t: string) => void }) {
  const [scope, setScope] = useState<"component" | "complete_asset">("component");
  const [component, setComponent] = useState("");
  const [fault, setFault] = useState("");
  const [sentBy, setSentBy] = useState<"technician" | "vendor">("technician");
  const [vendorId, setVendorId] = useState("");
  const [sentOn, setSentOn] = useState(formatDate(today));
  const [backOn, setBackOn] = useState(formatDate(addDays(today, 7)));
  const [ref, setRef] = useState("");
  const [estimate, setEstimate] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const target = useMemo(() => ({ table: "work_orders" as const, recordId: jobId }), [jobId]);
  const photos = usePhotoSlots(target, {}, onError);
  return (
    <BottomSheet title="Send for outside repair" onClose={onClose} preventClose={busy}>
      {photos.input}
      <h2 className="m-0 text-[22px] font-bold">Send for outside repair</h2>
      <SegmentedControl label="What was sent" value={scope} onChange={setScope} options={[{ value: "component", label: "A part" }, { value: "complete_asset", label: "The whole asset" }]} />
      {scope === "component" ? <TextField label="Part" required maxLength={120} value={component} onChange={(e) => setComponent(e.target.value)} placeholder="e.g. Compressor, PCB, motor" /> : null}
      <TextAreaField label="Fault" rows={2} maxLength={1000} value={fault} onChange={(e) => setFault(e.target.value)} />
      <SelectField label="Vendor" required placeholder="Choose the vendor" value={vendorId} onChange={(e) => setVendorId(e.target.value)} options={vendors.map((v) => ({ value: v.id, label: v.name }))} />
      <SegmentedControl label="How it went" value={sentBy} onChange={setSentBy} options={[{ value: "technician", label: "I took it" }, { value: "vendor", label: "Vendor collected" }]} />
      <div className="grid grid-cols-2 gap-3">
        <TextField label="Sent on" inputMode="numeric" value={sentOn} onChange={(e) => setSentOn(e.target.value)} />
        <TextField label="Expected back" inputMode="numeric" value={backOn} onChange={(e) => setBackOn(e.target.value)} />
      </div>
      <TextField label="Gate pass / challan no." maxLength={60} value={ref} onChange={(e) => setRef(e.target.value)} />
      <TextField label="Estimated cost (₹)" inputMode="decimal" value={estimate} onChange={(e) => setEstimate(e.target.value)} />
      <PhotoCapture label="Photo of what was sent" state={photos.stateOf("dispatch")} onTake={() => photos.take("dispatch")} onRetry={() => photos.retry("dispatch")} />
      {error ? <StepError>{error}</StepError> : null}
      <div className="flex flex-col gap-2.5">
        <Button
          icon={Truck}
          loading={busy}
          disabled={photos.uploading > 0}
          onClick={() =>
            start(async () => {
              const r = await sendOutFromJob(jobId, { scope, component, fault, sentBy, vendorId, sentOn, backOn, dispatchRef: ref, estimate, photo: photos.pathOf("dispatch") });
              if (r.error) setError(r.error);
              else onDone(r.success ?? "Recorded.");
            })
          }
        >
          Record send-out
        </Button>
        <Button variant="secondary" disabled={busy} onClick={onClose}>
          Cancel
        </Button>
      </div>
    </BottomSheet>
  );
}

function ReturnSheet({ jobId, repair, today, onClose, onDone, onError }: { jobId: string; repair: RepairItem; today: string; onClose: () => void; onDone: (t: string) => void; onError: (t: string) => void }) {
  const [returnedOn, setReturnedOn] = useState(formatDate(today));
  const [outcome, setOutcome] = useState<RepairOutcome | "">("");
  const [actual, setActual] = useState("");
  const [remarks, setRemarks] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const target = useMemo(() => ({ table: "work_orders" as const, recordId: jobId }), [jobId]);
  const photos = usePhotoSlots(target, {}, onError);
  return (
    <BottomSheet title="Received back" onClose={onClose} preventClose={busy}>
      {photos.input}
      <div>
        <h2 className="m-0 text-[22px] font-bold">Received back</h2>
        <p className="m-0 text-base text-text-2">
          {repair.what} from {repair.vendor}. Once recorded it can&apos;t be changed.
        </p>
      </div>
      <TextField label="Came back on" inputMode="numeric" value={returnedOn} onChange={(e) => setReturnedOn(e.target.value)} />
      <SelectField
        label="Outcome"
        required
        placeholder="Choose the outcome"
        value={outcome}
        onChange={(e) => setOutcome(e.target.value as RepairOutcome)}
        options={(["repaired", "replaced", "not_repairable"] as const).map((o) => ({ value: o, label: OUTCOME_LABEL[o] }))}
      />
      <TextField label="Actual cost (₹)" inputMode="decimal" value={actual} onChange={(e) => setActual(e.target.value)} placeholder={repair.estimate !== null ? String(repair.estimate) : undefined} />
      <TextAreaField label="Remarks" rows={2} maxLength={1000} value={remarks} onChange={(e) => setRemarks(e.target.value)} />
      <PhotoCapture label="Photo on return" state={photos.stateOf("return")} onTake={() => photos.take("return")} onRetry={() => photos.retry("return")} />
      {error ? <StepError>{error}</StepError> : null}
      <div className="flex flex-col gap-2.5">
        <Button
          icon={PackageCheck}
          loading={busy}
          disabled={!outcome || photos.uploading > 0}
          onClick={() =>
            start(async () => {
              const r = await updateRepairFromJob(repair.id, { kind: "return", returnedOn, outcome, actual, remarks, photo: photos.pathOf("return") });
              if (r.error) setError(r.error);
              else onDone(r.success ?? "Recorded.");
            })
          }
        >
          Record return
        </Button>
        <Button variant="secondary" disabled={busy} onClick={onClose}>
          Cancel
        </Button>
      </div>
    </BottomSheet>
  );
}

function EtdSheet({ repair, onClose, onDone }: { repair: RepairItem; onClose: () => void; onDone: (t: string) => void }) {
  const [backOn, setBackOn] = useState(formatDate(repair.expectedBackOn));
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();
  return (
    <BottomSheet title="Change expected date" onClose={onClose} preventClose={busy}>
      <h2 className="m-0 text-[22px] font-bold">Change expected date</h2>
      <TextField label="Expected back" inputMode="numeric" value={backOn} onChange={(e) => setBackOn(e.target.value)} hint="If this date passes too, the office is told again." />
      {error ? <StepError>{error}</StepError> : null}
      <div className="flex flex-col gap-2.5">
        <Button
          loading={busy}
          onClick={() =>
            start(async () => {
              const r = await updateRepairFromJob(repair.id, { kind: "etd", backOn });
              if (r.error) setError(r.error);
              else onDone(r.success ?? "Saved.");
            })
          }
        >
          Save
        </Button>
        <Button variant="secondary" disabled={busy} onClick={onClose}>
          Cancel
        </Button>
      </div>
    </BottomSheet>
  );
}
