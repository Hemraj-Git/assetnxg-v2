"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Download, Printer, Search } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { inputClass } from "@/components/ui/field";
import { formatDate } from "@/lib/dates";
import { LAYOUTS, MAX_PRINT, perSheet, type QrKind } from "@/lib/qr";
import { formatCount } from "@/lib/table-params";
import { cn } from "cn";
import type { QrChoice } from "./data";

const SHOW_MAX = 400;

/** Canvas QR print wizard: choose → layout → preview and print (the print
 *  view), with a PDF download. */
export function QrChooser({
  kind,
  choices,
  buildings,
  categories,
  timeZone,
}: {
  kind: QrKind;
  choices: QrChoice[];
  buildings: { id: string; name: string }[];
  categories: { id: string; name: string }[];
  timeZone: string;
}) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [q, setQ] = useState("");
  const [buildingId, setBuildingId] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [neverPrinted, setNeverPrinted] = useState(false);

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return choices.filter(
      (c) =>
        (!buildingId || c.buildingId === buildingId) &&
        (!categoryId || c.categoryId === categoryId) &&
        (!neverPrinted || !c.lastPrintedAt) &&
        (!needle || `${c.code} ${c.name} ${c.place}`.toLowerCase().includes(needle)),
    );
  }, [choices, q, buildingId, categoryId, neverPrinted]);

  const chosen = choices.filter((c) => selected.has(c.id));
  const sheets = Math.ceil(chosen.length / perSheet(kind));
  const tooMany = chosen.length > MAX_PRINT;
  const qs = new URLSearchParams({ kind, codes: chosen.map((c) => c.code).join(",") }).toString();
  const never = choices.filter((c) => !c.lastPrintedAt).length;
  const l = LAYOUTS[kind];
  const noun = kind === "room" ? "rooms" : "assets";

  const toggle = (id: string) =>
    setSelected((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
      <section className="flex min-w-0 flex-col gap-3 rounded-md border border-border bg-surface p-5 max-sm:p-4">
        <h2 className="text-card-title">1 · Choose {noun}</h2>
        <div className="flex flex-wrap items-center gap-2">
          <span className="relative min-w-48 flex-1">
            <Search aria-hidden className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-text-3" />
            <input
              aria-label={`Search ${noun}`}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search number, name or place"
              className={cn(inputClass, "h-8 pl-8 text-[13px]")}
            />
          </span>
          <select
            aria-label="Building"
            value={buildingId}
            onChange={(e) => setBuildingId(e.target.value)}
            className={cn(inputClass, "h-8 w-auto max-w-44 cursor-pointer pr-8 text-[13px]")}
          >
            <option value="">All buildings</option>
            {buildings.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
          {kind === "asset" && (
            <select
              aria-label="Category"
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className={cn(inputClass, "h-8 w-auto max-w-44 cursor-pointer pr-8 text-[13px]")}
            >
              <option value="">All categories</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          )}
          <label className="flex h-8 cursor-pointer items-center gap-2 rounded-sm border border-border-strong px-2.5 text-[13px] has-checked:border-primary has-checked:bg-primary-weak">
            <input type="checkbox" checked={neverPrinted} onChange={(e) => setNeverPrinted(e.target.checked)} className="size-3.5 accent-(--color-primary)" />
            Never printed ({never})
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-small">
          <span className="text-text-3">
            {formatCount(shown.length)} shown{shown.length > SHOW_MAX ? ` (first ${SHOW_MAX}; search to narrow)` : ""}
          </span>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={shown.length === 0}
            onClick={() => setSelected((s) => new Set([...s, ...shown.map((c) => c.id)]))}
          >
            Select all shown
          </Button>
          <Button type="button" variant="ghost" size="sm" disabled={selected.size === 0} onClick={() => setSelected(new Set())}>
            Clear
          </Button>
        </div>
        <ul className="max-h-[520px] overflow-y-auto rounded-sm border border-border">
          {shown.length === 0 ? (
            <li className="px-3 py-4 text-small text-text-3">
              {choices.length === 0
                ? kind === "room"
                  ? "No rooms yet. Add them in Locations."
                  : "No assets yet. Add them in Assets."
                : "Nothing matches."}
            </li>
          ) : (
            shown.slice(0, SHOW_MAX).map((c) => (
              <li key={c.id} className="border-b border-border last:border-b-0">
                <label className="flex cursor-pointer items-center gap-3 px-3 py-2 hover:bg-sunken has-checked:bg-primary-weak">
                  <input
                    type="checkbox"
                    checked={selected.has(c.id)}
                    onChange={() => toggle(c.id)}
                    className="size-4 flex-none accent-(--color-primary)"
                  />
                  <span className="id w-20 flex-none text-text-2">{c.code}</span>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-cell font-medium">{c.name}</span>
                    <span className="truncate text-small text-text-3">{c.place}</span>
                  </span>
                  <span className="flex-none text-small text-text-3 tabular-nums">
                    {c.lastPrintedAt ? `Printed ${formatDate(c.lastPrintedAt, timeZone)}` : "Never printed"}
                  </span>
                </label>
              </li>
            ))
          )}
        </ul>
      </section>

      <aside className="flex flex-col gap-4">
        <section className="flex flex-col gap-3 rounded-md border border-border bg-surface p-5 max-sm:p-4">
          <h2 className="text-card-title">2 · Layout</h2>
          <div className="flex items-start gap-4">
            <SheetDiagram kind={kind} filled={Math.min(chosen.length, perSheet(kind))} />
            <div className="flex flex-col gap-1 text-small">
              <span className="font-medium text-text">
                {kind === "room" ? "Room placards" : "Asset labels"} · {l.width} × {l.height} mm
              </span>
              <span className="text-text-2">
                {perSheet(kind)} per A4 sheet{kind === "room" ? ", with your logo; cut along the dashed lines" : " (4 across, 5 down) on sticker sheets"}.
              </span>
              <span className="text-text-3">Print at 100% (actual size), not &ldquo;fit to page&rdquo;.</span>
            </div>
          </div>
        </section>

        <section className="flex flex-col gap-3 rounded-md border border-border bg-surface p-5 max-sm:p-4">
          <h2 className="text-card-title">3 · Preview and print</h2>
          <p className="text-small text-text-2">
            {chosen.length === 0
              ? `Choose the ${noun} to print.`
              : `${formatCount(chosen.length)} ${chosen.length === 1 ? (kind === "room" ? "placard" : "label") : kind === "room" ? "placards" : "labels"} on ${sheets} A4 ${sheets === 1 ? "sheet" : "sheets"}.`}
          </p>
          {tooMany && <p className="text-small font-medium text-danger-ink">Print up to {MAX_PRINT} at a time.</p>}
          <div className="flex flex-wrap gap-2">
            {chosen.length > 0 && !tooMany ? (
              <>
                <Link href={`/print/qr?${qs}`} className={buttonVariants()}>
                  <Printer aria-hidden /> Preview and print
                </Link>
                <a href={`/print/qr/pdf?${qs}`} className={buttonVariants({ variant: "secondary" })}>
                  <Download aria-hidden /> Download PDF
                </a>
              </>
            ) : (
              <>
                <Button disabled>
                  <Printer aria-hidden /> Preview and print
                </Button>
                <Button variant="secondary" disabled>
                  <Download aria-hidden /> Download PDF
                </Button>
              </>
            )}
          </div>
          <p className="text-small text-text-3">Printing or downloading records today as the &ldquo;last printed&rdquo; date.</p>
        </section>
      </aside>
    </div>
  );
}

/** A small A4 outline with the label grid; the first sheet's filled cells
 *  are shaded. */
function SheetDiagram({ kind, filled }: { kind: QrKind; filled: number }) {
  const l = LAYOUTS[kind];
  const scale = 0.32;
  return (
    <svg width={210 * scale} height={297 * scale} viewBox="0 0 210 297" aria-hidden className="flex-none rounded-xs border border-border bg-white">
      {Array.from({ length: perSheet(kind) }, (_, i) => {
        const x = l.marginX + (i % l.cols) * l.width;
        const y = l.marginY + Math.floor(i / l.cols) * l.height;
        return (
          <rect
            key={i}
            x={x + 1.5}
            y={y + 1.5}
            width={l.width - 3}
            height={l.height - 3}
            rx={2}
            fill={i < filled ? "var(--color-primary)" : "none"}
            fillOpacity={i < filled ? 0.25 : 0}
            stroke="#9ca3af"
            strokeWidth={1.5}
            strokeDasharray="4 3"
          />
        );
      })}
    </svg>
  );
}
