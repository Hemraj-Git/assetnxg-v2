import type { ReactNode } from "react";

// Page panels for record pages (asset page style): a titled card, a facts
// grid and a figure tile.

export function Panel({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="flex min-w-0 flex-col gap-3 rounded-md border border-border bg-surface p-5 max-sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-card-title">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export function Facts({ items }: { items: { k: string; v: ReactNode }[] }) {
  return (
    <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
      {items.map((i) => (
        <div key={i.k} className="flex min-w-0 flex-col gap-0.5">
          <dt className="text-xs text-text-3">{i.k}</dt>
          <dd className="break-words text-cell">{i.v}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Kpi({ label, value, note, tone }: { label: string; value: string; note?: string; tone?: string }) {
  return (
    <div className="flex flex-col gap-1 rounded-md border border-border bg-surface px-4 py-3">
      <span className="text-xs font-medium text-text-3 uppercase">{label}</span>
      <span className={`text-[20px] leading-7 font-semibold tabular-nums ${tone ?? ""}`}>{value}</span>
      {note && <span className="truncate text-small text-text-3">{note}</span>}
    </div>
  );
}
