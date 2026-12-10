"use client";

import Link from "next/link";
import { useState } from "react";
import { Download, Search, UserRound } from "lucide-react";
import { TableMessage } from "@/components/data-table/table-message";
import { Button } from "@/components/ui/button";
import { inputClass } from "@/components/ui/field";
import { formatDate, formatTime } from "@/lib/dates";
import { matchGuest, type GuestRow } from "@/lib/guests";
import { cn } from "cn";

const PERIODS = [
  { value: "30", label: "Last 30 days" },
  { value: "90", label: "Last 90 days" },
  { value: "365", label: "Last year" },
  { value: "all", label: "All time" },
] as const;

/** The guest list: search, a period, and Export CSV. */
export function GuestsView({ rows, timeZone }: { rows: GuestRow[]; timeZone: string }) {
  const [find, setFind] = useState("");
  const [period, setPeriod] = useState<(typeof PERIODS)[number]["value"]>("90");
  // Read the clock once, not on every render.
  const [now] = useState(() => Date.now());
  const since = period === "all" ? null : new Date(now - Number(period) * 86_400_000).toISOString();
  const shown = rows.filter((r) => matchGuest(r, find) && (!since || r.lastVisit >= since));
  const when = (ts: string) => `${formatDate(ts, timeZone)} ${formatTime(ts, timeZone)}`;

  const exportCsv = () => {
    const cell = (v: string | number | null) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const lines = [
      ["Name", "Email", "Mobile", "First visit", "Last visit", "Visits", "Check-ins", "Requests"].map(cell).join(","),
      ...shown.map((r) => [r.name, r.email, r.phone, r.firstVisit, r.lastVisit, r.visits, r.checkIns, r.requests].map(cell).join(",")),
    ];
    const blob = new Blob([lines.join("\r\n")], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "guests.csv";
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative min-w-60 flex-1 sm:max-w-80">
          <span className="sr-only">Search guests</span>
          <Search aria-hidden className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-text-3" />
          <input value={find} onChange={(e) => setFind(e.target.value)} placeholder="Name, email or mobile" className={cn(inputClass, "h-8 pl-8 text-[13px]")} />
        </label>
        <label className="sr-only" htmlFor="guests-period">
          Period
        </label>
        <select id="guests-period" value={period} onChange={(e) => setPeriod(e.target.value as typeof period)} className={cn(inputClass, "h-8 w-auto cursor-pointer pr-8 text-[13px]")}>
          {PERIODS.map((p) => (
            <option key={p.value} value={p.value}>
              {p.label}
            </option>
          ))}
        </select>
        <span className="flex-1" />
        <Button variant="secondary" size="sm" onClick={exportCsv} disabled={shown.length === 0}>
          <Download aria-hidden /> Export CSV
        </Button>
      </div>
      {shown.length === 0 ? (
        <div className="rounded-md border border-border bg-surface">
          <TableMessage icon={UserRound}>
            {rows.length === 0 ? "No guests yet. Visitors appear here once they use guest access (the room QR code or the guest sign-in)." : "Nothing matches."}
          </TableMessage>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-md border border-border bg-surface">
          <table className="w-full min-w-[760px] border-separate border-spacing-0 text-cell">
            <thead>
              <tr>
                {["Guest", "Mobile", "First visit", "Last visit", "Visits", "Check-ins", "Requests"].map((h, i) => (
                  <th key={h} scope="col" className={cn("border-b border-border px-4 py-2.5 text-left text-[12.5px] font-medium text-text-2", i >= 4 && "text-right")}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.key} className="hover:bg-sunken">
                  <th scope="row" className="border-b border-border px-4 py-2.5 text-left font-normal">
                    <span className="flex flex-col">
                      <span className="font-medium">{r.name}</span>
                      <span className="text-small text-text-3">{r.email ?? "No email"}</span>
                    </span>
                  </th>
                  <td className="border-b border-border px-4 py-2.5 tabular-nums">{r.phone ?? "—"}</td>
                  <td className="border-b border-border px-4 py-2.5 tabular-nums">{when(r.firstVisit)}</td>
                  <td className="border-b border-border px-4 py-2.5 tabular-nums">{when(r.lastVisit)}</td>
                  <td className="border-b border-border px-4 py-2.5 text-right tabular-nums">{r.visits}</td>
                  <td className="border-b border-border px-4 py-2.5 text-right tabular-nums">{r.checkIns}</td>
                  <td className="border-b border-border px-4 py-2.5 text-right tabular-nums">
                    {r.requests > 0 && r.email ? (
                      <Link href={`/admin/service-requests?view=all&q=${encodeURIComponent(r.email)}`}>{r.requests}</Link>
                    ) : (
                      r.requests
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-small text-text-3">Each visit is a separate guest sign-in; visits with the same email are one guest here. Staff never appear on this list.</p>
    </section>
  );
}
