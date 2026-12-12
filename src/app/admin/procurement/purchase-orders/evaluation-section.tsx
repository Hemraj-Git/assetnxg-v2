"use client";

import { FormProvider, useWatch } from "react-hook-form";
import { FormRootError, FormTextarea, useFieldError } from "@/components/form/fields";
import { useZodForm } from "@/components/form/use-zod-form";
import { evaluationSchema, type EvaluationValues } from "@/lib/schemas/procurement-forms";
import { useState, useTransition } from "react";
import { Pencil, Star, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { daysBetween, formatDate, todayIso } from "@/lib/dates";
import { saveEvaluation } from "@/lib/payment-actions";
import { CRITERIA, CRITERION_LABEL, criteriaFor, lowCriteria, ratingAverage, type Criterion, type Ratings } from "@/lib/payments";
import type { DocumentCheck, Evaluation } from "@/lib/payments-server";
import type { PoDetail } from "@/lib/purchase-orders-server";
import { cn } from "cn";

type Notice = { error: string | null; success: string | null };

/** What happened on this order, beside the criteria it helps to judge. */
function facts(po: PoDetail, documents: DocumentCheck[], previous: { average: number; count: number } | null, timeZone: string): Partial<Record<Criterion, string>> {
  const out: Partial<Record<Criterion, string>> = {};
  const done = po.serviceChecks.find((c) => c.status === "done");
  const arrived =
    po.kind === "service"
      ? (done?.answeredAt ?? null)
      : po.receipts
          .filter((g) => g.status === "signed")
          .map((g) => g.receivedOn)
          .sort()
          .at(-1) ?? null;
  const arrivedOn = arrived ? (arrived.length === 10 ? arrived : todayIso(timeZone, new Date(arrived))) : null;
  if (po.deliverBy && arrivedOn) {
    const late = daysBetween(po.deliverBy, arrivedOn);
    out.delivery = late > 0 ? `${late} ${late === 1 ? "day" : "days"} late (due ${formatDate(po.deliverBy)}, came ${formatDate(arrivedOn)})` : `On time (due ${formatDate(po.deliverBy)}, came ${formatDate(arrivedOn)})`;
  }
  const rejected = po.receipts.filter((g) => g.status === "signed").reduce((n, g) => n + g.lines.reduce((m, l) => m + l.rejected, 0), 0);
  const notSatisfactory = po.serviceChecks.filter((c) => c.status === "not_satisfactory").length;
  if (po.kind === "goods") out.quality = rejected ? `${rejected} rejected on delivery` : "Nothing rejected on delivery";
  else out.quality = [done?.rating ? `The requester rated it ${done.rating} of 5` : null, notSatisfactory ? `${notSatisfactory} × not satisfactory` : null].filter(Boolean).join(" · ") || undefined;
  const waived = documents.filter((d) => d.status === "waived");
  if (documents.length) out.compliance = waived.length ? `Never provided: ${waived.map((d) => d.label).join(", ")}` : "Everything asked for was provided";
  if (previous) out.past_performance = `Average ${previous.average} of 5 over ${previous.count} earlier ${previous.count === 1 ? "order" : "orders"}`;
  return out;
}

export function Stars({ value }: { value: number }) {
  return (
    <span className="flex items-center gap-0.5" role="img" aria-label={`${value} of 5`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} aria-hidden className={n <= value ? "size-3.5 fill-current text-warning" : "size-3.5 text-text-3"} />
      ))}
    </span>
  );
}

/** The vendor rated on six criteria once the requisition is completed
 *  (owner, 01-12-2026): by the Executive or Manager, corrected only by the
 *  Manager, never by the requester. */
export function EvaluationSection({
  po,
  evaluation,
  documents,
  previous,
  canEvaluate,
  isPm,
  timeZone,
  onNotice,
}: {
  po: PoDetail;
  evaluation: Evaluation | null;
  documents: DocumentCheck[];
  /** The vendor's average over its earlier evaluations; null on its first,
   *  when Past Performance isn't rated. */
  previous: { average: number; count: number } | null;
  canEvaluate: boolean;
  isPm: boolean;
  timeZone: string;
  onNotice: (n: Notice) => void;
}) {
  const [editing, setEditing] = useState(false);
  const low = evaluation ? lowCriteria(evaluation.ratings) : [];
  return (
    <div className="flex flex-col gap-3">
      {evaluation ? (
        <>
          <p className="text-cell">
            <span className="font-semibold tabular-nums">{evaluation.average.toFixed(2)}</span> of 5
          </p>
          <dl className="grid grid-cols-[1fr_max-content] gap-x-4 gap-y-1 text-small">
            {CRITERIA.map((c) => (
              <div key={c} className="contents">
                <dt className="text-text-2">{CRITERION_LABEL[c]}</dt>
                <dd>
                  {evaluation.ratings[c] === null ? <span className="text-text-3">Not rated</span> : <Stars value={evaluation.ratings[c]} />}
                </dd>
              </div>
            ))}
          </dl>
          <p className="text-small text-text-2">“{evaluation.remarks}”</p>
          {low.length > 0 && (
            <p className="flex items-center gap-1.5 text-small font-medium text-warning-ink">
              <TriangleAlert aria-hidden className="size-4 flex-none" /> Rated 1 on {low.map((c) => CRITERION_LABEL[c]).join(", ")}
            </p>
          )}
          <p className="text-xs text-text-3">
            {evaluation.evaluatedBy}, {formatDate(evaluation.evaluatedAt, timeZone)}
            {evaluation.correctedAt ? ` · corrected by ${evaluation.correctedBy}, ${formatDate(evaluation.correctedAt, timeZone)}` : ""}
          </p>
        </>
      ) : (
        <p className="text-small text-text-3">
          {po.requisitionStatus === "completed" ? "Not evaluated yet." : "The vendor is evaluated once the requisition is completed."}
        </p>
      )}
      {canEvaluate && po.requisitionStatus === "completed" && (!evaluation || isPm) && (
        <Button size="sm" variant={evaluation ? "secondary" : "default"} className="w-fit" onClick={() => setEditing(true)}>
          {evaluation ? <Pencil aria-hidden /> : <Star aria-hidden />} {evaluation ? "Correct it" : "Evaluate the vendor"}
        </Button>
      )}
      {editing && (
        <EvaluationDialog
          po={po}
          evaluation={evaluation}
          hasEarlier={previous !== null}
          facts={facts(po, documents, previous, timeZone)}
          onClose={() => setEditing(false)}
          onDone={(n) => {
            setEditing(false);
            onNotice(n);
          }}
        />
      )}
    </div>
  );
}

function EvaluationDialog({
  po,
  evaluation,
  hasEarlier,
  facts: known,
  onClose,
  onDone,
}: {
  po: PoDetail;
  evaluation: Evaluation | null;
  /** The vendor was evaluated before: Past Performance is rated too. */
  hasEarlier: boolean;
  facts: Partial<Record<Criterion, string>>;
  onClose: () => void;
  onDone: (n: Notice) => void;
}) {
  const criteria = criteriaFor(hasEarlier);
  const [schema] = useState(() => evaluationSchema(criteria));
  const form = useZodForm<EvaluationValues>(schema, {
    ratings: Object.fromEntries(Object.entries(evaluation?.ratings ?? {}).filter(([, n]) => typeof n === "number")) as Record<string, number>,
    remarks: evaluation?.remarks ?? "",
  });
  const [pending, start] = useTransition();
  const ratings = (useWatch({ control: form.control, name: "ratings" }) ?? {}) as Partial<Ratings>;
  const all = criteria.every((c) => ratings[c]);
  // Past Performance is empty when there is no earlier evaluation.
  const complete = (r: Partial<Ratings>) => ({ ...r, past_performance: hasEarlier ? (r.past_performance ?? null) : null }) as Ratings;
  const submit = form.handleSubmit((v) => {
    form.clearErrors("root.server");
    start(async () => {
      const r = await saveEvaluation(po.id, complete(v.ratings as Partial<Ratings>), v.remarks);
      if (r.error) form.setError("root.server", { message: r.error });
      else onDone(r);
    });
  });
  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent size="lg">
        <FormProvider {...form}>
          <DialogHeader>
            <DialogTitle className="text-card-title">
              {evaluation ? "Correct the evaluation of" : "Evaluate"} {po.vendorName}
            </DialogTitle>
            <DialogDescription>{po.code} · 1 is poor, 5 is excellent. Every criterion and the remarks are needed.</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-4">
            <FormRootError />
            {criteria.map((c) => (
              <RatingRow key={c} criterion={c} fact={known[c]} value={ratings[c]} onPick={(n) => form.setValue(`ratings.${c}`, n, { shouldValidate: true })} />
            ))}
            {!hasEarlier && <p className="text-xs text-text-3">Past Performance isn&apos;t asked: this is the vendor&apos;s first evaluation here.</p>}
            <FormTextarea label="Remarks" name="remarks" rows={3} maxLength={1000} />
            {all && <p className="text-small text-text-2 tabular-nums">Average: {ratingAverage(complete(ratings)).toFixed(2)} of 5</p>}
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose} disabled={pending}>
              Back
            </Button>
            <Button type="button" loading={pending} onClick={() => void submit()}>
              Save the evaluation
            </Button>
          </DialogFooter>
        </FormProvider>
      </DialogContent>
    </Dialog>
  );
}

/** One criterion rated 1 to 5, with its own problem under it. */
function RatingRow({ criterion: c, fact, value, onPick }: { criterion: Criterion; fact?: string; value?: number | null; onPick: (n: number) => void }) {
  const error = useFieldError(`ratings.${c}`);
  return (
    <fieldset className="flex flex-col gap-1.5">
      <legend className="text-[13px] font-medium">{CRITERION_LABEL[c]}</legend>
      {fact && <p className="text-xs text-text-3">{fact}</p>}
      <div className="flex gap-1.5">
        {[1, 2, 3, 4, 5].map((n) => (
          <label
            key={n}
            className={cn(
              "flex size-10 cursor-pointer items-center justify-center rounded-sm border text-cell font-medium has-focus-visible:ring-2 has-focus-visible:ring-primary",
              value === n ? "border-primary bg-primary-weak text-primary-ink" : "border-border-strong text-text-2 hover:bg-sunken",
            )}
          >
            <input type="radio" name={`ev-${c}`} value={n} checked={value === n} onChange={() => onPick(n)} className="sr-only" aria-label={`${CRITERION_LABEL[c]}: ${n} of 5`} />
            {n}
          </label>
        ))}
      </div>
      {error && <p className="text-xs font-medium text-danger">{error}</p>}
    </fieldset>
  );
}
