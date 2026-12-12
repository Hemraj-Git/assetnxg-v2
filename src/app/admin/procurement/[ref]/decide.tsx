"use client";

import { useState } from "react";
import { FormProvider } from "react-hook-form";
import { Check, Undo2, X } from "lucide-react";
import { FormTextarea } from "@/components/form/fields";
import { useZodForm } from "@/components/form/use-zod-form";
import { Button } from "@/components/ui/button";
import { decisionSchema, type DecisionValues } from "@/lib/schemas/procurement-forms";

export type Decision = "approve" | "send_back" | "reject";

/** Approve, send back or reject in place, with remarks needed for the last
 *  two (owner, 10-12-2026: decisions happen in the Next step panel). */
export function Decide({
  busy,
  intro,
  approveLabel = "Approve",
  sendBackLabel,
  sendBackHint,
  noApprove = false,
  noReject = false,
  extra,
  onDecide,
}: {
  busy: boolean;
  intro?: React.ReactNode;
  approveLabel?: string;
  sendBackLabel: string;
  sendBackHint?: string;
  noApprove?: boolean;
  noReject?: boolean;
  /** More buttons beside these (a PDF, a "change" toggle). */
  extra?: React.ReactNode;
  onDecide: (d: Decision, remarks: string) => void;
}) {
  const form = useZodForm<DecisionValues>(decisionSchema, { decision: "approve", remarks: "" });
  const [chosen, setChosen] = useState<Decision | null>(null);
  const go = (d: Decision) => {
    setChosen(d);
    form.setValue("decision", d);
    void form.handleSubmit((v) => onDecide(v.decision, v.remarks))();
  };
  return (
    <FormProvider {...form}>
      <div className="flex flex-wrap gap-4">
        {intro && <div className="flex-[1_1_320px] text-cell text-text-2">{intro}</div>}
        <div className="flex flex-[1_1_340px] flex-col gap-2">
          <FormTextarea
            name="remarks"
            label={`Remarks (needed to ${noApprove ? "ask for more or reject" : noReject ? "send back" : "send back or reject"})`}
            rows={2}
            maxLength={1000}
            help={sendBackHint}
          />
          <div className="flex flex-wrap gap-2">
            {!noApprove && (
              <Button loading={busy && chosen === "approve"} disabled={busy} onClick={() => go("approve")}>
                <Check aria-hidden /> {approveLabel}
              </Button>
            )}
            <Button variant="secondary" disabled={busy} onClick={() => go("send_back")}>
              <Undo2 aria-hidden /> {sendBackLabel}
            </Button>
            {extra}
            {!noReject && (
              <Button variant="ghost" className="ml-auto text-danger" disabled={busy} onClick={() => go("reject")}>
                <X aria-hidden /> Reject
              </Button>
            )}
          </div>
        </div>
      </div>
    </FormProvider>
  );
}
