"use client";

import { useId, useState } from "react";
import { Check, Undo2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { inputClass } from "@/components/ui/field";
import { cn } from "cn";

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
  sendBackHint: string;
  noApprove?: boolean;
  noReject?: boolean;
  /** More buttons beside these (a PDF, a "change" toggle). */
  extra?: React.ReactNode;
  onDecide: (d: Decision, remarks: string) => void;
}) {
  const id = useId();
  const [remarks, setRemarks] = useState("");
  const [tried, setTried] = useState<Decision | null>(null);
  const needs = (d: Decision) => d !== "approve" && !remarks.trim();
  const go = (d: Decision) => {
    setTried(d);
    if (!needs(d)) onDecide(d, remarks);
  };
  return (
    <div className="flex flex-wrap gap-4">
      {intro && <div className="flex-[1_1_320px] text-cell text-text-2">{intro}</div>}
      <div className="flex flex-[1_1_340px] flex-col gap-2">
        <label htmlFor={`${id}-r`} className="text-[13px] font-medium">
          Remarks <span className="font-normal text-text-3">(needed to {noApprove ? "ask for more or reject" : noReject ? "send back" : "send back or reject"})</span>
        </label>
        <textarea
          id={`${id}-r`}
          rows={2}
          maxLength={1000}
          value={remarks}
          onChange={(e) => setRemarks(e.target.value)}
          aria-invalid={tried && needs(tried) ? true : undefined}
          aria-describedby={`${id}-h`}
          className={cn(inputClass, "h-auto min-h-16 py-2")}
        />
        <p id={`${id}-h`} className={cn("text-xs", tried && needs(tried) ? "font-medium text-danger" : "text-text-3")}>
          {tried && needs(tried) ? "Say why, so they know what to change." : sendBackHint}
        </p>
        <div className="flex flex-wrap gap-2">
          {!noApprove && (
            <Button loading={busy && tried === "approve"} disabled={busy} onClick={() => go("approve")}>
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
  );
}
