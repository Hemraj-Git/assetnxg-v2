import type { Metadata } from "next";
import { Suspense } from "react";
import { LabelSheet } from "@/components/qr/labels";
import { requireAdmin } from "@/lib/auth";
import { parseCodes, perSheet, toSheets, type QrKind } from "@/lib/qr";
import { requestOrigin } from "@/lib/request-origin";
import { loadLabels } from "../../admin/qr-codes/data";
import { PrintToolbar } from "./print-toolbar";

export const metadata: Metadata = { title: "Print QR labels" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

// True A4 sheets of QR labels (canvas QR print wizard: preview → print).
// Outside the app shell so nothing but the sheets prints. ?kind=room|asset
// &codes=ROM-0001,ROM-0002 (up to 400).
export default function PrintQrPage({ searchParams }: Props) {
  return (
    <Suspense fallback={<p className="p-6 text-small text-text-3">Preparing the sheets…</p>}>
      <Sheets searchParams={searchParams} />
    </Suspense>
  );
}

async function Sheets({ searchParams }: Props) {
  const { ctx, supabase } = await requireAdmin();
  const query = await searchParams;
  const kind: QrKind = query.kind === "room" ? "room" : "asset";
  const codes = parseCodes(query.codes);
  const [items, origin] = await Promise.all([loadLabels(supabase, ctx.brand.id, kind, codes), requestOrigin()]);
  const sheets = toSheets(items, kind);
  const brand = { name: ctx.brand.name, shortName: ctx.brand.shortName, logoUrl: ctx.brand.logoUrl };
  const noun = kind === "room" ? (items.length === 1 ? "room placard" : "room placards") : items.length === 1 ? "asset label" : "asset labels";
  const qs = new URLSearchParams({ kind, codes: items.map((i) => i.code).join(",") }).toString();

  return (
    <div className="qr-print min-h-dvh bg-sunken" data-kind={kind}>
      <style>{`
        @page { size: A4; margin: 0; }
        .qr-print .qr-sheet { margin: 16px auto; box-shadow: 0 1px 4px rgb(0 0 0 / 0.18); }
        @media print {
          html, body, .qr-print { background: #ffffff !important; }
          .no-print { display: none !important; }
          .qr-print .qr-sheet { margin: 0; box-shadow: none; break-after: page; }
          .qr-print .qr-sheet:last-child { break-after: auto; }
          .qr-print[data-kind="asset"] .qr-sheet > div { outline-color: transparent !important; }
        }
      `}</style>
      <PrintToolbar
        kind={kind}
        ids={items.map((i) => i.id)}
        summary={
          items.length === 0
            ? "Nothing to print. Go back and choose rooms or assets."
            : `${items.length} ${noun} on ${sheets.length} A4 ${sheets.length === 1 ? "sheet" : "sheets"} (${perSheet(kind)} per sheet). Print at 100% (actual size).`
        }
        pdfHref={`/print/qr/pdf?${qs}`}
        backHref={`/admin/qr-codes?kind=${kind}`}
      />
      {sheets.map((sheet, i) => (
        <LabelSheet key={i} kind={kind} items={sheet} brand={brand} origin={origin} />
      ))}
    </div>
  );
}
