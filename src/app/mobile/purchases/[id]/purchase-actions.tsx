"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Check, CircleCheck, Pencil, Send, Undo2, X } from "lucide-react";
import { BottomSheet, Button, ButtonLink, Card, TextAreaField, Toast } from "@/components/field";
import { sendBackText, type ApprovalStage } from "@/lib/procurement";
import { decideApproval, submitRequisition, withdrawRequisition, type Decision } from "@/lib/requisition-actions";

const SHEET: Record<Decision | "withdraw", { title: string; label: string; button: string; required: boolean; hint: string }> = {
  approve: { title: "Approve", label: "Remarks", button: "Approve", required: false, hint: "Optional." },
  send_back: { title: "Send back", label: "What should change?", button: "Send back", required: true, hint: "They see this." },
  reject: { title: "Reject", label: "Why is it rejected?", button: "Reject", required: true, hint: "The requester sees this." },
  withdraw: { title: "Withdraw", label: "Why?", button: "Withdraw", required: false, hint: "Optional." },
};


/** The buttons for this person: decide the step waiting for them (the HOD's
 *  selection is above, with the quotations), or (the requester) send,
 *  change or withdraw. */
export function PurchaseActions({
  id,
  code,
  approvalId,
  stage = null,
  urgent = false,
  canSend,
  canWithdraw,
}: {
  id: string;
  code: string;
  approvalId: string | null;
  stage?: ApprovalStage | null;
  urgent?: boolean;
  canSend: boolean;
  canWithdraw: boolean;
}) {
  const [sheet, setSheet] = useState<Decision | "withdraw" | null>(null);
  const [remarks, setRemarks] = useState("");
  const [tried, setTried] = useState(false);
  const [toast, setToast] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  const [busy, start] = useTransition();
  // Once decided (or sent, or withdrawn), the buttons go at once and the page
  // reloads to show the next step (audit L14, 08-12-2026).
  const [done, setDone] = useState<string | null>(null);
  const router = useRouter();
  const finish = (r: { error: string | null; success: string | null }, fallback: string) => {
    if (r.error) return setToast({ tone: "error", text: r.error });
    setSheet(null);
    setToast(null);
    setDone(r.success ?? fallback);
    router.refresh();
  };

  const open = (s: Decision | "withdraw") => {
    setRemarks("");
    setTried(false);
    setSheet(s);
  };
  const confirm = () => {
    if (!sheet) return;
    setTried(true);
    if (SHEET[sheet].required && !remarks.trim()) return;
    const s = sheet;
    start(async () => {
      const r = s === "withdraw" ? await withdrawRequisition(id, remarks) : await decideApproval(approvalId!, s, remarks);
      finish(r, "Done.");
    });
  };

  if (done) {
    return (
      <Card className="flex-row items-center gap-3 border-success-tint bg-success-tint">
        <CircleCheck className="h-6 w-6 shrink-0 text-success" strokeWidth={2.25} aria-hidden />
        <p role="status" className="m-0 text-base font-semibold text-success">
          {done}
        </p>
      </Card>
    );
  }
  if (!approvalId && !canSend && !canWithdraw) return null;
  const base = sheet ? SHEET[sheet] : null;
  const t =
    base && sheet === "send_back"
      ? { ...base, title: stage === "selection" ? "Ask for more quotations on" : base.title, label: stage === "selection" ? "What's missing?" : base.label, hint: sendBackText(stage, urgent) }
      : base;

  return (
    <>
      <div className="flex flex-col gap-2">
        {approvalId ? (
          <>
            {stage !== "selection" ? (
              <Button icon={Check} onClick={() => open("approve")}>
                Approve
              </Button>
            ) : null}
            <div className="grid grid-cols-2 gap-2">
              <Button variant="secondary" icon={Undo2} onClick={() => open("send_back")}>
                {stage === "selection" ? "More quotations" : "Send back"}
              </Button>
              <Button variant="secondary" icon={X} onClick={() => open("reject")}>
                Reject
              </Button>
            </div>
          </>
        ) : null}
        {canSend ? (
          <>
            <Button
              icon={Send}
              loading={busy}
              onClick={() =>
                start(async () => {
                  finish(await submitRequisition(id), "Sent.");
                })
              }
            >
              Send for approval
            </Button>
            <ButtonLink href={`/mobile/purchases/new?edit=${id}`} variant="secondary" icon={Pencil}>
              Change it
            </ButtonLink>
          </>
        ) : null}
        {canWithdraw ? (
          <Button variant="secondary" onClick={() => open("withdraw")}>
            Withdraw the request
          </Button>
        ) : null}
      </div>

      {t ? (
        <BottomSheet title={`${t.title} ${code}`} onClose={() => !busy && setSheet(null)} preventClose={busy}>
          <div className="flex flex-col gap-4">
            <TextAreaField
              label={t.label}
              required={t.required}
              rows={3}
              maxLength={1000}
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              hint={t.hint}
              error={tried && t.required && !remarks.trim() ? "Say why, so they know what to change." : undefined}
            />
            <Button variant={sheet === "reject" || sheet === "withdraw" ? "destructive" : "primary"} loading={busy} onClick={confirm}>
              {t.button}
            </Button>
          </div>
        </BottomSheet>
      ) : null}

      {toast ? (
        <div className="pointer-events-none fixed inset-x-3 bottom-[calc(24px+env(safe-area-inset-bottom))] z-40 mx-auto max-w-[456px]">
          <div className="pointer-events-auto">
            <Toast tone={toast.tone} onDismiss={() => setToast(null)}>
              {toast.text}
            </Toast>
          </div>
        </div>
      ) : null}
    </>
  );
}
