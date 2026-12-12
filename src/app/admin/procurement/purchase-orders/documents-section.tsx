"use client";

import { FormProvider, useWatch } from "react-hook-form";
import { FormRootError, FormTextarea, useFieldError } from "@/components/form/fields";
import { useZodForm } from "@/components/form/use-zod-form";
import { receivedDocumentSchema, type ReceivedDocumentValues } from "@/lib/schemas/procurement-forms";
import { useState, useTransition } from "react";
import { Check, CircleCheck, CircleDashed, CircleSlash, Paperclip, Undo2, X, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { StatusChip } from "@/components/ui/status-chip";
import { formatDate, formatTime } from "@/lib/dates";
import { confirmDocument, waiveDocument } from "@/lib/payment-actions";
import { DOCUMENT_STATUS_LABEL, DOCUMENT_STATUS_TONE, documentsText, type DocumentStatus } from "@/lib/payments";
import type { DocumentCheck } from "@/lib/payments-server";
import { CHECK_HEADING_LABEL, type CheckHeading } from "@/lib/procurement";
import { fileSize, kindForDocument } from "@/lib/procurement-files";
import { ProcurementFilesPanel, uploadProcurementFile } from "../procurement-files-panel";
import { SimpleDialog } from "./po-dialogs";

type Notice = { error: string | null; success: string | null };
const ICON: Record<DocumentStatus, LucideIcon> = { pending: CircleDashed, received: CircleCheck, waived: CircleSlash };

/** What the vendor must provide on this order (owner, 01-12-2026): the
 *  Executive marks each one received; only the Manager can waive one, with a
 *  reason. The requisition can't complete while one is still to come.
 *  Owner, 10-12-2026: they are recorded with the delivery ("Record goods
 *  received"); one that comes later is marked received here, with its file.
 *  This is the only place their files are kept. */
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
                    <ProcurementFilesPanel table="po_document_checks" recordId={d.id} files={d.files} kinds={["warranty", "manual", "delivery_note", "invoice", "other"]} canAdd={open && d.status === "pending"} />
                  )}
                </li>
              ))}
          </ul>
        </div>
      ))}
      {dialog?.kind === "confirm" && <ReceivedDialog d={dialog.d} onClose={() => setDialog(null)} onDone={finish} />}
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

/** Mark a document received, with its file if there is one. */
function ReceivedDialog({ d, onClose, onDone }: { d: DocumentCheck; onClose: () => void; onDone: (n: Notice) => void }) {
  const form = useZodForm<ReceivedDocumentValues>(receivedDocumentSchema, { note: "", file: null });
  const file = useWatch({ control: form.control, name: "file" });
  const fileError = useFieldError("file", form.control);
  const [pending, start] = useTransition();
  const submit = form.handleSubmit((v) => {
    form.clearErrors("root.server");
    start(async () => {
      if (v.file) {
        const problem = await uploadProcurementFile({ table: "po_document_checks", recordId: d.id, kind: kindForDocument(d.label), file: v.file });
        if (problem) return form.setError("root.server", { message: problem });
      }
      onDone(await confirmDocument(d.id, true, v.note));
    });
  });
  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent size="sm">
        <FormProvider {...form}>
          <DialogHeader>
            <DialogTitle className="text-card-title">Received: {d.label}</DialogTitle>
            <DialogDescription>You have it from the vendor. It is recorded with your name and the time.</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-3">
            <FormRootError />
            <div className="flex flex-wrap items-center gap-2 rounded-sm border border-dashed border-border-strong p-3">
              {file ? (
                <span className="flex min-w-0 flex-1 items-center gap-1.5 text-small">
                  <span className="min-w-0 truncate">{file.name}</span>
                  <span className="text-xs text-text-3">{fileSize(file.size)}</span>
                  <Button type="button" variant="ghost" size="icon-xs" aria-label="Remove the file" onClick={() => form.setValue("file", null, { shouldValidate: true })}>
                    <X aria-hidden />
                  </Button>
                </span>
              ) : (
                <span className="flex-1 text-small text-text-3">Its file, if you have one: PDF or a photo, up to 25 MB.</span>
              )}
              <label className="relative inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-sm border border-border-strong bg-surface px-2.5 text-[12.5px] font-medium hover:bg-sunken">
                <Paperclip aria-hidden className="size-3.5" /> {file ? "Choose another" : "Attach"}
                <input
                  type="file"
                  accept="application/pdf,image/jpeg,image/png,image/webp"
                  aria-label={`Attach ${d.label}`}
                  className="absolute inset-0 size-full cursor-pointer opacity-0"
                  onChange={(e) => {
                    const f = e.target.files?.[0] ?? null;
                    e.target.value = "";
                    if (f) form.setValue("file", f, { shouldValidate: true });
                  }}
                />
              </label>
            </div>
            {fileError && <p className="text-xs font-medium text-danger">{fileError}</p>}
            <FormTextarea label="Note" name="note" optional rows={2} maxLength={500} />
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" disabled={pending} onClick={onClose}>
              Cancel
            </Button>
            <Button type="button" loading={pending} onClick={() => void submit()}>
              <Check aria-hidden /> Mark received
            </Button>
          </DialogFooter>
        </FormProvider>
      </DialogContent>
    </Dialog>
  );
}
