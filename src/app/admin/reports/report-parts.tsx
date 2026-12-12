"use client";

import { useMoney } from "@/components/org-format";
import Link from "next/link";
import { useEffect, useMemo, useState, useSyncExternalStore, useTransition } from "react";
import { flushSync } from "react-dom";
import { ArrowDown, ArrowUp, Download, Printer, RefreshCw, Star } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { DateInput } from "@/components/ui/date-field";
import { inputClass } from "@/components/ui/field";
import { formatDate, formatTime, parseDisplayDate } from "@/lib/dates";
import { formatAmount } from "@/lib/money";
import type { FilterKind, ReportColumn, ReportDef, ReportResult, ReportValue } from "@/lib/reports";
import { formatCount } from "@/lib/table-params";
import { cn } from "cn";

// ───────────── Library with favourites (this browser) ─────────────

const FAV_KEY = "assetnxg:reports:favourites";
function readFavs(): string {
  try {
    return window.localStorage.getItem(FAV_KEY) ?? "[]";
  } catch {
    return "[]";
  }
}
function onStorage(cb: () => void) {
  window.addEventListener("storage", cb);
  return () => window.removeEventListener("storage", cb);
}

export function ReportLibrary({ reports }: { reports: Pick<ReportDef, "key" | "title" | "description" | "group">[] }) {
  const raw = useSyncExternalStore(onStorage, readFavs, () => "[]");
  const [local, setLocal] = useState<string[] | null>(null);
  const favs = useMemo<string[]>(() => {
    if (local) return local;
    try {
      const v = JSON.parse(raw);
      return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
    } catch {
      return [];
    }
  }, [raw, local]);
  function toggle(key: string) {
    const next = favs.includes(key) ? favs.filter((k) => k !== key) : [...favs, key];
    setLocal(next);
    try {
      window.localStorage.setItem(FAV_KEY, JSON.stringify(next));
    } catch {
      // Private window: kept for this visit only.
    }
  }
  const groups = [
    ...(favs.length ? [{ name: "Favourites", items: reports.filter((r) => favs.includes(r.key)) }] : []),
    ...[...new Set(reports.map((r) => r.group))].map((g) => ({ name: g, items: reports.filter((r) => r.group === g) })),
  ].filter((g) => g.items.length > 0);

  return (
    <div className="flex flex-col gap-6">
      {groups.map((g) => (
        <section key={g.name} className="flex flex-col gap-2">
          <h2 className="text-card-title">{g.name}</h2>
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {g.items.map((r) => {
              const fav = favs.includes(r.key);
              return (
                <li key={r.key} className="flex items-start gap-2 rounded-md border border-border bg-surface p-4 hover:border-border-strong">
                  <Link href={`/admin/reports/${r.key}`} className="flex min-w-0 flex-1 flex-col gap-1 no-underline">
                    <span className="text-[14px] font-semibold text-text">{r.title}</span>
                    <span className="text-small text-text-2">{r.description}</span>
                  </Link>
                  <Button variant="ghost" size="icon" aria-pressed={fav} aria-label={fav ? `Remove ${r.title} from favourites` : `Add ${r.title} to favourites`} onClick={() => toggle(r.key)}>
                    <Star aria-hidden className={cn("size-4", fav ? "fill-warning text-warning" : "text-text-3")} />
                  </Button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}

// ───────────── Filters ─────────────

export type PlaceOption = { value: string; label: string; depth: 0 | 1 | 2 };

export function ReportFilters({
  filters,
  values,
  dateLabel,
  places,
  people,
  departments = [],
}: {
  filters: FilterKind[];
  values: { from: string; to: string; place: string; asset: string; person: string; department: string; type: string };
  dateLabel?: string;
  places: PlaceOption[];
  people: { id: string; name: string }[];
  departments?: { id: string; name: string }[];
}) {
  const [pending, start] = useTransition();
  const [from, setFrom] = useState(formatDate(values.from));
  const [to, setTo] = useState(formatDate(values.to));
  const [place, setPlace] = useState(values.place);
  const [asset, setAsset] = useState(values.asset);
  const [person, setPerson] = useState(values.person);
  const [department, setDepartment] = useState(values.department);
  const [type, setType] = useState(values.type);
  const [error, setError] = useState<string | null>(null);

  function apply(e: React.FormEvent) {
    e.preventDefault();
    const q = new URLSearchParams();
    if (filters.includes("dates")) {
      const f = parseDisplayDate(from);
      const t = parseDisplayDate(to);
      if (!f || !t) return setError("Enter the dates as DD-MM-YYYY.");
      q.set("from", f);
      q.set("to", t);
    }
    if (filters.includes("place") && place) q.set("place", place);
    if (filters.includes("asset") && asset.trim()) q.set("asset", asset.trim());
    if (filters.includes("person") && person) q.set("person", person);
    if (filters.includes("department") && department) q.set("department", department);
    if (filters.includes("type") && type) q.set("type", type);
    setError(null);
    // The report is kept in the browser (TanStack Query): a new address is a
    // new query, fetched without re-rendering the page. A history entry, so
    // Back returns to the previous filters.
    start(() => window.history.pushState(null, "", `${window.location.pathname}?${q.toString()}`));
  }

  if (filters.length === 0) return null;
  return (
    <form onSubmit={apply} className="flex flex-wrap items-end gap-3 rounded-md border border-border bg-surface p-4 print:hidden">
      {filters.includes("dates") && (
        <>
          <Field label={`${dateLabel ?? "Date"} from`} id="r-from">
            <DateInput id="r-from" label={`${dateLabel ?? "Date"} from`} value={from} onChange={setFrom} optional className="w-40" />
          </Field>
          <Field label="to" id="r-to">
            <DateInput id="r-to" label={`${dateLabel ?? "Date"} to`} value={to} onChange={setTo} optional className="w-40" />
          </Field>
        </>
      )}
      {filters.includes("place") && (
        <Field label="Location" id="r-place">
          <select id="r-place" value={place} onChange={(e) => setPlace(e.target.value)} className={cn(inputClass, "h-9 w-56 cursor-pointer pr-8")}>
            <option value="">Everywhere</option>
            {places.map((p) => (
              <option key={p.value} value={p.value}>
                {"  ".repeat(p.depth)}
                {p.label}
              </option>
            ))}
          </select>
        </Field>
      )}
      {filters.includes("asset") && (
        <Field label="Asset" id="r-asset">
          <input id="r-asset" value={asset} onChange={(e) => setAsset(e.target.value)} placeholder="Asset ID or name" className={cn(inputClass, "h-9 w-48")} />
        </Field>
      )}
      {filters.includes("person") && (
        <Field label="Person" id="r-person">
          <select id="r-person" value={person} onChange={(e) => setPerson(e.target.value)} className={cn(inputClass, "h-9 w-48 cursor-pointer pr-8")}>
            <option value="">Everyone</option>
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </Field>
      )}
      {filters.includes("department") && (
        <Field label="Department" id="r-department">
          <select id="r-department" value={department} onChange={(e) => setDepartment(e.target.value)} className={cn(inputClass, "h-9 w-48 cursor-pointer pr-8")}>
            <option value="">All departments</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </Field>
      )}
      {filters.includes("type") && (
        <Field label="What was bought" id="r-type">
          <select id="r-type" value={type} onChange={(e) => setType(e.target.value)} className={cn(inputClass, "h-9 w-44 cursor-pointer pr-8")}>
            <option value="">Everything</option>
            <option value="asset">Assets</option>
            <option value="consumable">Consumables</option>
            <option value="service">Services</option>
          </select>
        </Field>
      )}
      <Button type="submit" loading={pending}>
        Show
      </Button>
      {error && <span className="text-small font-medium text-danger-ink">{error}</span>}
    </form>
  );
}

function Field({ label, id, children }: { label: string; id: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-xs font-medium text-text-2">
        {label}
      </label>
      {children}
    </div>
  );
}

// ───────────── Table ─────────────

function show(v: ReportValue, kind: ReportColumn["kind"], timeZone: string, locale: string): string {
  if (v === null || v === undefined || v === "") return "—";
  switch (kind) {
    case "date":
      return typeof v === "string" ? formatDate(v) : String(v);
    case "datetime":
      return typeof v === "string" ? `${formatDate(v, timeZone)} ${formatTime(v, timeZone)}` : String(v);
    case "number":
      return typeof v === "number" ? formatCount(v) : String(v);
    case "money":
      return typeof v === "number" ? formatAmount(v, locale) : String(v);
    case "percent":
      return typeof v === "number" ? `${v}%` : String(v);
    default:
      return String(v);
  }
}
const numeric = (k: ReportColumn["kind"]) => k === "number" || k === "money" || k === "percent";
const ROW_BATCH = 200;

export function ReportTable({
  result,
  timeZone,
  csvHref,
  onRefresh,
  refreshing = false,
}: {
  result: ReportResult;
  timeZone: string;
  csvHref: string;
  /** Load the report again (its TanStack query). */
  onRefresh: () => void;
  refreshing?: boolean;
}) {
  const { symbol, locale } = useMoney();
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 } | null>(null);
  const rows = useMemo(() => {
    if (!sort) return result.rows;
    return [...result.rows].sort((a, b) => {
      const x = a[sort.key];
      const y = b[sort.key];
      if (x === null || x === undefined) return 1;
      if (y === null || y === undefined) return -1;
      return (typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), "en", { numeric: true })) * sort.dir;
    });
  }, [result.rows, sort]);
  // A long report draws its rows in batches, so the page stays quick; Print
  // and Export CSV always have every row.
  const [limit, setLimit] = useState(ROW_BATCH);
  const shown = rows.length > limit ? rows.slice(0, limit) : rows;
  const print = () => {
    if (shown.length === rows.length) return window.print();
    flushSync(() => setLimit(Infinity));
    window.print();
  };
  useEffect(() => {
    // The browser's own Print (Ctrl+P) gets every row too.
    const all = () => flushSync(() => setLimit(Infinity));
    window.addEventListener("beforeprint", all);
    return () => window.removeEventListener("beforeprint", all);
  }, []);

  return (
    <section className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        <span className="text-small text-text-2">
          {formatCount(result.rows.length)} {result.rows.length === 1 ? "row" : "rows"}
          {result.columns.some((c) => c.kind === "money") ? ` · amounts in ${symbol}` : ""}
        </span>
        <div className="flex flex-wrap gap-2">
          <Button variant="ghost" size="sm" loading={refreshing} onClick={onRefresh}>
            <RefreshCw aria-hidden /> Refresh
          </Button>
          <Button variant="secondary" size="sm" onClick={print}>
            <Printer aria-hidden /> Print / PDF
          </Button>
          <a href={csvHref} className={buttonVariants({ variant: "secondary", size: "sm" })}>
            <Download aria-hidden /> Export CSV
          </a>
        </div>
      </div>
      {result.note && <p className="text-small text-text-2">{result.note}</p>}
      {rows.length === 0 ? (
        <p className="rounded-md border border-border bg-surface p-6 text-center text-small text-text-3">Nothing matches these filters.</p>
      ) : (
        <div className="overflow-x-auto rounded-md border border-border bg-surface print:overflow-visible print:border-0">
          <table className="w-full border-separate border-spacing-0 text-cell print:text-[10px]">
            <thead>
              <tr>
                {result.columns.map((c) => {
                  const active = sort?.key === c.key;
                  return (
                    <th
                      key={c.key}
                      scope="col"
                      aria-sort={active ? (sort!.dir === 1 ? "ascending" : "descending") : "none"}
                      className={cn("sticky top-0 border-b border-border bg-surface px-3 py-2 text-[12.5px] font-medium whitespace-nowrap text-text-2", numeric(c.kind) ? "text-right" : "text-left")}
                    >
                      <button
                        type="button"
                        className="inline-flex items-center gap-1 hover:text-text print:pointer-events-none"
                        onClick={() => setSort((s) => (s?.key === c.key ? (s.dir === 1 ? { key: c.key, dir: -1 } : null) : { key: c.key, dir: 1 }))}
                      >
                        {c.label}
                        {active && (sort!.dir === 1 ? <ArrowUp aria-hidden className="size-3" /> : <ArrowDown aria-hidden className="size-3" />)}
                      </button>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {shown.map((r, i) => (
                <tr key={i} className="hover:bg-sunken/60">
                  {result.columns.map((c) => (
                    <td
                      key={c.key}
                      className={cn(
                        "border-b border-border px-3 py-1.5 align-top",
                        numeric(c.kind) && "text-right tabular-nums",
                        c.kind === "id" && "id whitespace-nowrap",
                        (c.kind === "date" || c.kind === "datetime") && "whitespace-nowrap tabular-nums",
                      )}
                    >
                      {show(r[c.key] ?? null, c.kind, timeZone, locale)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
            {result.totals && (
              <tfoot>
                <tr className="font-semibold">
                  {result.columns.map((c) => (
                    <td key={c.key} className={cn("px-3 py-2", numeric(c.kind) && "text-right tabular-nums")}>
                      {result.totals![c.key] !== undefined ? show(result.totals![c.key], c.kind, timeZone, locale) : ""}
                    </td>
                  ))}
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      )}
      {shown.length < rows.length && (
        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <span className="text-small text-text-2">
            Showing {formatCount(shown.length)} of {formatCount(rows.length)} rows.
          </span>
          <Button variant="secondary" size="sm" onClick={() => setLimit((n) => n + ROW_BATCH)}>
            Show {formatCount(Math.min(ROW_BATCH, rows.length - shown.length))} more
          </Button>
          <Button variant="ghost" size="sm" onClick={() => setLimit(Infinity)}>
            Show all
          </Button>
        </div>
      )}
    </section>
  );
}
