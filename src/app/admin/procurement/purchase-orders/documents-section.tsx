"use client";

import { useState, useTransition } from "react";
import { Check, CircleCheck, CircleDashed, CircleSlash, Paperclip, Undo2, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { StatusChip } from "@/components/ui/status-chip";
import { formatDate, formatTime } from "@/lib/dates";
import { confirmDocument, waiveDocument } from "@/lib/payment-actions";
import { DOCUMENT_STATUS_LABEL, DOCUMENT_STATUS_TONE, documentsText, type DocumentStatus } from "@/lib/payments";
import type { DocumentCheck } from "@/lib/payments-server";
import { CHECK_HEADING_LABEL, type CheckHeading } from "@/lib/procurement";
import { ProcurementFilesPanel } from "../procurement-files-panel";
import { SimpleDialog } from "./po-dialogs";

type Notice = { error: string | null; success: string | null };
const ICON: Record<DocumentStatus, LucideIcon> = { pending: CircleDashed, received: CircleCheck, waived: CircleSlash };

/** What the vendor must provide on this order (owner, 01-12-2026): the
 *  Executive marks each one received; only the Manager can waive one, with a
 *  reason. The requisition can't complete while one is still to come. */
export function DocumentsSection({
  documents,
  canConfirm,
  isPm,
  open,
  timeZone,
  onNotice,
}: {
  documents: DocumentCheck[];
  /** The Procurement Executive or Manager. */
  canConfirm: boolean;
  isPm: boolean;
  /** The requisition isn't completed: they can still change. */
  open: boolean;
  timeZone: string;
  onNotice: (n: Notice) => void;
}) {
  const [dialog, setDialog] = useState<{ kind: "confirm" | "waive"; d: DocumentCheck } | null>(null);
  const [files, setFiles] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const waiting = documents.filter((d) => d.status === "pending").length;
  const finish = (r: Notice) => {
    onNotice(r);
    if (!r.error) setDialog(null);
  };
  const run = (task: () => Promise<Notice>) => start(async () => finish(await task()));
  const headings = (["delivery", "service", "invoice"] as CheckHeading[]).filter((h) => documents.some((d) => d.heading === h));

  if (documents.length === 0) return <p className="text-small text-text-3">Nothing was asked for on this order.</p>;
  return (
    <div className="flex flex-col gap-3">
      <p className="text-small text-text-2">
        {documentsText(documents)}
        {waiting > 0 && open ? ". The requisition completes once every one is received, or the Manager says it isn't needed." : "."}
      </p>
      {headings.map((h) => (
        <div key={h} className="flex flex-col gap-1">
          <span className="text-xs font-medium text-text-3">{CHECK_HEADING_LABEL[h]}</span>
          <ul className="flex flex-col divide-y divide-border rounded-sm border border-border">
            {documents
              .filter((d) => d.heading === h)
              .map((d) => (
                <li key={d.id} className="flex flex-col gap-1.5 p-2.5">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="min-w-0 flex-1 text-cell font-medium">{d.label}</span>
                    <StatusChip tone={DOCUMENT_STATUS_TONE[d.status]} icon={ICON[d.status]}>
                      {DOCUMENT_STATUS_LABEL[d.status]}
                    </StatusChip>
                  </span>
                  {d.decidedAt && (
                    <span className="text-small text-text-2">
                      {d.decidedByName}, {formatDate(d.decidedAt, timeZone)} {formatTime(d.decidedAt, timeZone)}
                      {d.note ? `: “${d.note}”` : ""}
                    </span>
                  )}
                  {canConfirm && (open || d.files.length > 0) && (
                    <span className="flex flex-wrap gap-2">
                      {open && d.status === "pending" && (
                        <Button size="sm" disabled={busy} onClick={() => setDialog({ kind: "confirm", d })}>
                          <Check aria-hidden /> Received
                        </Button>
                      )}
                      {open && d.status === "pending" && isPm && (
                        <Button size="sm" variant="secondary" disabled={busy} onClick={() => setDialog({ kind: "waive", d })}>
                          Not needed
                        </Button>
                      )}
                      {open && (d.status === "received" || (d.status === "waived" && isPm)) && (
                        <Button size="sm" variant="ghost" disabled={busy} onClick={() => run(() => confirmDocument(d.id, false, ""))}>
                          <Undo2 aria-hidden /> Not received
                        </Button>
                      )}
                      <Button size="sm" variant="ghost" aria-expanded={files === d.id} onClick={() => setFiles(files === d.id ? null : d.id)}>
                        <Paperclip aria-hidden /> Files ({d.files.length})
                      </Button>
                    </span>
                  )}
                  {canConfirm && files === d.id && (
                    <ProcurementFilesPanel table="po_document_checks" recordId={d.id} files={d.files} kinds={["warranty", "manual", "delivery_note", "invoice", "other"]} canAdd={open} />
                  )}
                </li>
              ))}
          </ul>
        </div>
      ))}
      {dialog?.kind === "confirm" && (
        <SimpleDialog
          title={`Received: ${dialog.d.label}`}
          description="You have it from the vendor. It is recorded with your name and the time."
          fields={[{ key: "note", label: "Note (optional)", initial: "", multiline: true }]}
          button="Mark received"
          pending={busy}
          onClose={() => setDialog(null)}
          onConfirm={(v) => run(() => confirmDocument(dialog.d.id, true, v.note))}
        />
      )}
      {dialog?.kind === "waive" && (
        <SimpleDialog
          title={`${dialog.d.label} isn't needed?`}
          description="The requisition can then complete without it. Your reason is kept and shown to the requester."
          fields={[{ key: "why", label: "Why isn't it needed?", initial: "", required: true, multiline: true }]}
          button="Not needed"
          pending={busy}
          onClose={() => setDialog(null)}
          onConfirm={(v) => run(() => waiveDocument(dialog.d.id, v.why))}
        />
      )}
    </div>
  );
}
