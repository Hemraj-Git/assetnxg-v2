"use client";

import { useRef, useState, useTransition } from "react";
import { Camera, FileText, Paperclip, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { inputClass } from "@/components/ui/field";
import { attachProcurementFile, prepareProcurementUpload, removeProcurementFile } from "@/lib/procurement-file-actions";
import {
  FILE_KIND_LABEL,
  fileProblem,
  fileSize,
  photoProblem,
  procurementFileHref,
  type ProcurementFileKind,
  type ProcurementFileTable,
} from "@/lib/procurement-files";
import { cn } from "cn";

export type ProcurementFile = { id: string; kind: ProcurementFileKind; path: string; name: string; size: number; createdAt: string };

function put(url: string, file: File): Promise<boolean> {
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.setRequestHeader("content-type", file.type);
    xhr.setRequestHeader("x-upsert", "false");
    const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    if (key) xhr.setRequestHeader("apikey", key);
    xhr.onload = () => resolve(xhr.status >= 200 && xhr.status < 300);
    xhr.onerror = () => resolve(false);
    xhr.send(file);
  });
}

/** Upload one file and put it on its record: null when done, else what went
 *  wrong in plain words. Also used by forms that attach a file as they save
 *  (the quotation wizard, goods received). */
export async function uploadProcurementFile(input: {
  table: ProcurementFileTable;
  recordId: string;
  kind: ProcurementFileKind;
  file: File;
  photo?: boolean;
}): Promise<string | null> {
  const { table, recordId, kind, file, photo = false } = input;
  const problem = photo ? photoProblem(file) : fileProblem(file);
  if (problem) return `${file.name}: ${problem}`;
  const ticket = await prepareProcurementUpload({ table, recordId, type: file.type, size: file.size, photo });
  if (ticket.error || !ticket.url || !ticket.path) return ticket.error ?? "Couldn't upload. Try again.";
  if (!(await put(ticket.url, file))) return `${file.name}: the upload didn't finish. Check your connection and try again.`;
  const r = await attachProcurementFile({ table, recordId, kind, path: ticket.path, name: file.name, size: file.size, type: file.type });
  return r.error;
}

/** The files on one record (quotation, PO, receipt): open them; the
 *  procurement roles add more and remove what doesn't belong. With
 *  `photos`: photos of the goods received, as thumbnails, several at once
 *  (a phone offers its camera). */
export function ProcurementFilesPanel({
  table,
  recordId,
  files,
  kinds,
  canAdd,
  photos = false,
}: {
  table: ProcurementFileTable;
  recordId: string;
  files: ProcurementFile[];
  kinds: ProcurementFileKind[];
  canAdd: boolean;
  photos?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [kind, setKind] = useState<ProcurementFileKind>(kinds[0]);
  const [message, setMessage] = useState<{ tone: "error" | "ok"; text: string } | null>(null);
  const [busy, start] = useTransition();

  const upload = (list: File[]) => {
    for (const file of list) {
      const problem = photos ? photoProblem(file) : fileProblem(file);
      if (problem) return setMessage({ tone: "error", text: `${file.name}: ${problem}` });
    }
    start(async () => {
      let added = 0;
      for (const file of list) {
        setMessage({ tone: "ok", text: `Uploading ${file.name}…` });
        const failed = await uploadProcurementFile({ table, recordId, kind: photos ? "photo" : kind, file, photo: photos });
        if (failed) return setMessage({ tone: "error", text: failed });
        added += 1;
      }
      setMessage({ tone: "ok", text: added === 1 ? `${list[0].name} added.` : `${added} photos added.` });
    });
  };

  if (photos) {
    return (
      <div className="flex flex-col gap-2">
        {files.length === 0 ? (
          <p className="text-small text-text-3">No photos yet.</p>
        ) : (
          <ul className="flex flex-wrap gap-2">
            {files.map((f) => (
              <li key={f.id} className="relative">
                <a href={procurementFileHref(f.path)} target="_blank" rel="noreferrer" className="block size-20 overflow-hidden rounded-sm border border-border bg-sunken">
                  {/* eslint-disable-next-line @next/next/no-img-element -- a short signed link from our own route, not a static image */}
                  <img src={procurementFileHref(f.path)} alt={f.name} className="size-full object-cover" loading="lazy" />
                </a>
                {canAdd && (
                  <Button
                    size="icon-xs"
                    variant="secondary"
                    aria-label={`Remove ${f.name}`}
                    disabled={busy}
                    className="absolute -top-1.5 -right-1.5 rounded-full"
                    onClick={() =>
                      start(async () => {
                        const r = await removeProcurementFile(f.id);
                        setMessage(r.error ? { tone: "error", text: r.error } : { tone: "ok", text: r.success ?? "Removed." });
                      })
                    }
                  >
                    <X aria-hidden />
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
        {canAdd && (
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={input}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              className="sr-only"
              tabIndex={-1}
              onChange={(e) => {
                const list = Array.from(e.target.files ?? []);
                e.target.value = "";
                if (list.length) upload(list);
              }}
            />
            <Button size="sm" variant="secondary" loading={busy} onClick={() => input.current?.click()}>
              <Camera aria-hidden /> Add photos
            </Button>
            <span className="text-xs text-text-3">Optional · JPEG, PNG or WebP, up to 25 MB each</span>
          </div>
        )}
        {message && <p className={cn("text-xs", message.tone === "error" ? "font-medium text-danger" : "text-text-2")}>{message.text}</p>}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      {files.length === 0 ? (
        <p className="text-small text-text-3">No files yet.</p>
      ) : (
        <ul className="flex flex-col gap-1">
          {files.map((f) => (
            <li key={f.id} className="flex items-center gap-2 text-cell">
              <FileText aria-hidden className="size-4 flex-none text-text-3" />
              <a href={procurementFileHref(f.path)} target="_blank" rel="noreferrer" className="min-w-0 truncate">
                {f.name}
              </a>
              <span className="flex-none text-xs text-text-3">
                {FILE_KIND_LABEL[f.kind]} · {fileSize(f.size)}
              </span>
              {canAdd && (
                <Button
                  size="icon-xs"
                  variant="ghost"
                  aria-label={`Remove ${f.name}`}
                  disabled={busy}
                  onClick={() => start(async () => {
                    const r = await removeProcurementFile(f.id);
                    setMessage(r.error ? { tone: "error", text: r.error } : { tone: "ok", text: r.success ?? "Removed." });
                  })}
                >
                  <X aria-hidden />
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {canAdd && (
        <div className="flex flex-wrap items-center gap-2">
          {kinds.length > 1 && (
            <>
              <label htmlFor={`kind-${recordId}`} className="sr-only">
                What it is
              </label>
              <select id={`kind-${recordId}`} value={kind} onChange={(e) => setKind(e.target.value as ProcurementFileKind)} className={cn(inputClass, "h-8 w-auto text-[13px]")}>
                {kinds.map((k) => (
                  <option key={k} value={k}>
                    {FILE_KIND_LABEL[k]}
                  </option>
                ))}
              </select>
            </>
          )}
          <input
            ref={input}
            type="file"
            accept="application/pdf,image/jpeg,image/png,image/webp"
            className="sr-only"
            tabIndex={-1}
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) upload([f]);
            }}
          />
          <Button size="sm" variant="secondary" loading={busy} onClick={() => input.current?.click()}>
            <Paperclip aria-hidden /> Add a file
          </Button>
          <span className="text-xs text-text-3">PDF or photo, up to 25 MB</span>
        </div>
      )}
      {message && <p className={cn("text-xs", message.tone === "error" ? "font-medium text-danger" : "text-text-2")}>{message.text}</p>}
    </div>
  );
}
