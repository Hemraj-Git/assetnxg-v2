"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { ArrowLeft, Download, Printer } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import type { QrKind } from "@/lib/qr";
import { markPrinted } from "../../admin/qr-codes/actions";

/** Screen-only bar above the sheets: back, Print (records the print date,
 *  then opens the browser's print dialog), Download PDF. */
export function PrintToolbar({
  kind,
  ids,
  summary,
  pdfHref,
  backHref,
}: {
  kind: QrKind;
  ids: string[];
  summary: string;
  pdfHref: string;
  backHref: string;
}) {
  const [note, setNote] = useState<string | null>(null);
  const [pending, start] = useTransition();

  return (
    <div className="no-print sticky top-0 z-10 flex flex-wrap items-center gap-3 border-b border-border bg-surface px-4 py-3">
      <Link href={backHref} className={buttonVariants({ variant: "ghost" })}>
        <ArrowLeft aria-hidden /> Back
      </Link>
      <span className="flex-1 text-small text-text-2">{summary}</span>
      {note && <span className="text-small text-text-3">{note}</span>}
      <a href={pdfHref} className={buttonVariants({ variant: "secondary" })}>
        <Download aria-hidden /> Download PDF
      </a>
      <Button
        loading={pending}
        onClick={() =>
          start(async () => {
            const result = await markPrinted(kind, ids);
            setNote(result.error ?? null);
            window.print();
          })
        }
      >
        <Printer aria-hidden /> Print
      </Button>
    </div>
  );
}
