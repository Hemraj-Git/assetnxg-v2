"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { CircleCheck, ClipboardCheck, ClipboardList, Play, Save, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DetailDrawer, DrawerBody, DrawerFacts, DrawerHeader, DrawerSection } from "@/components/ui/detail-drawer";
import { FormMessage, inputClass } from "@/components/ui/field";
import { StatusChip } from "@/components/ui/status-chip";
import { formatDate, formatTime } from "@/lib/dates";
import { monthLabel } from "@/lib/procurement";
import { finishStockCount, saveStockCount, startStockCount, type CountInput } from "@/lib/store-actions";
import type { StockCountDetail, StockCountRow } from "@/lib/store-server";
import { cn } from "cn";

type Notice = { error: string | null; success: string | null };

function CountChip({ status }: { status: StockCountRow["status"] }) {
  return status === "finished" ? (
    <StatusChip tone="success" icon={CircleCheck}>
      Done
    </StatusChip>
  ) : (
    <StatusChip tone="info" icon={ClipboardList}>
      Counting
    </StatusChip>
  );
}

export function CountsView({
  counts,
  open,
  timeZone,
  isStore,
  canStart,
  thisMonth,
}: {
  counts: StockCountRow[];
  open: StockCountDetail | null;
  timeZone: string;
  /** The Store In-charge, or the Procurement Executive or Manager. */
  isStore: boolean;
  canStart: boolean;
  thisMonth: string;
}) {
  const router = useRouter();
  const [notice, setNotice] = useState<Notice>({ error: null, success: null });
  const [busy, start] = useTransition();

  const go = (id: string | null) => {
    const next = new URLSearchParams(window.location.search);
    if (id) next.set("open", id);
    else next.delete("open");
    const qs = next.toString();
    start(() => router.replace(`${window.location.pathname}${qs ? `?${qs}` : ""}`, { scroll: false }));
  };
  const when = (ts: string) => `${formatDate(ts, timeZone)} ${formatTime(ts, timeZone)}`;

  return (
    <>
      {(notice.error || notice.success) && <FormMessage tone={notice.error ? "error" : "success"}>{notice.error ?? notice.success}</FormMessage>}

      {canStart && (
        <div className="flex flex-wrap items-center gap-3 rounded-md border border-border bg-raised px-4 py-3">
          <p className="flex-1 text-[13.5px] text-text-2">Start {thisMonth}&apos;s count: it lists every item in the store with what the system has.</p>
          <Button
            loading={busy}
            onClick={() =>
              start(async () => {
                const r = await startStockCount();
                setNotice(r);
                if (r.id) go(r.id);
              })
            }
          >
            <Play aria-hidden /> Start the count
          </Button>
        </div>
      )}

      {counts.length === 0 ? (
        <p className="py-8 text-center text-[13.5px] text-text-2">No stock counts yet.</p>
      ) : (
        <div className="overflow-x-auto rounded-md border border-border">
          <table className="w-full text-cell">
            <thead className="bg-sunken text-left text-xs text-text-3">
              <tr>
                <th className="px-3 py-2 font-medium">Month</th>
                <th className="px-3 py-2 font-medium">Number</th>
                <th className="px-3 py-2 text-right font-medium">Counted</th>
                <th className="px-3 py-2 text-right font-medium">Differences</th>
                <th className="px-3 py-2 font-medium">Status</th>
              </tr>
            </thead>
            <tbody>
              {counts.map((c) => (
                <tr
                  key={c.id}
                  className={cn("cursor-pointer border-t border-border hover:bg-row-hover", open?.id === c.id && "bg-primary-weak")}
                  onClick={() => go(open?.id === c.id ? null : c.id)}
                >
                  <td className="px-3 py-2 font-medium">
                    <button type="button" className="text-left" onClick={(e) => (e.stopPropagation(), go(c.id))}>
                      {monthLabel(c.month)}
                    </button>
                  </td>
                  <td className="id px-3 py-2 text-text-2">{c.code}</td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    {c.counted} of {c.lines}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">{c.status === "finished" ? c.differences : "—"}</td>
                  <td className="px-3 py-2">
                    <CountChip status={c.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <DetailDrawer open={open !== null} onOpenChange={(o) => !o && go(null)} width={960}>
        {open && (
          <>
            <DrawerHeader id={open.code} title={`Stock count · ${monthLabel(open.month)}`} chips={<CountChip status={open.status} />} />
            <DrawerBody>
              <DrawerSection title="Count">
                <DrawerFacts
                  items={[
                    { label: "Started by", value: open.startedByName ?? "—" },
                    { label: "Counted", value: `${open.counted} of ${open.lines} items` },
                    ...(open.finishedAt
                      ? [{ label: "Finished", value: `${when(open.finishedAt)} by ${open.finishedByName ?? "—"} · ${open.differences === 0 ? "everything matched" : `${open.differences} corrected`}` }]
                      : []),
                  ]}
                />
              </DrawerSection>
              <DrawerSection title="Items">
                <CountSheet key={open.id} count={open} editable={isStore && open.status === "counting"} onNotice={setNotice} />
              </DrawerSection>
            </DrawerBody>
          </>
        )}
      </DetailDrawer>
    </>
  );
}

type Draft = Record<string, { counted: string; reason: string }>;

function CountSheet({ count, editable, onNotice }: { count: StockCountDetail; editable: boolean; onNotice: (n: Notice) => void }) {
  const [draft, setDraft] = useState<Draft>(() =>
    Object.fromEntries(count.items.map((i) => [i.spareId, { counted: i.counted === null ? "" : String(i.counted), reason: i.reason ?? "" }])),
  );
  const [find, setFind] = useState("");
  const [onlyDiff, setOnlyDiff] = useState(false);
  const [busy, start] = useTransition();

  const diff = (spareId: string, system: number) => {
    const c = draft[spareId]?.counted.trim();
    return c && /^\d+$/.test(c) ? Number(c) - system : null;
  };
  const shown = useMemo(() => {
    const q = find.trim().toLowerCase();
    return count.items.filter(
      (i) =>
        (!q || `${i.spareCode} ${i.spareName} ${i.whereKept ?? ""}`.toLowerCase().includes(q)) &&
        (!onlyDiff || (editable ? (diff(i.spareId, i.systemQty) ?? 0) !== 0 : (i.difference ?? 0) !== 0)),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [count.items, find, onlyDiff, draft, editable]);
  const lines = (): CountInput[] => count.items.map((i) => ({ spareId: i.spareId, counted: draft[i.spareId].counted, reason: draft[i.spareId].reason }));
  const left = count.items.filter((i) => !draft[i.spareId].counted.trim()).length;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <label className="relative min-w-48 flex-1">
          <Search aria-hidden className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-text-3" />
          <input aria-label="Find an item" placeholder="Find an item or shelf" value={find} onChange={(e) => setFind(e.target.value)} className={cn(inputClass, "pl-8")} />
        </label>
        <label className="flex items-center gap-2 text-[13.5px]">
          <input type="checkbox" checked={onlyDiff} onChange={(e) => setOnlyDiff(e.target.checked)} className="accent-(--color-primary)" />
          Only differences
        </label>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-cell">
          <thead className="text-left text-xs text-text-3">
            <tr>
              <th className="pb-1 font-normal">Item</th>
              <th className="pb-1 font-normal">Where kept</th>
              <th className="pb-1 text-right font-normal">{editable ? "System has" : "System had"}</th>
              <th className="pb-1 text-right font-normal">Counted</th>
              <th className="pb-1 text-right font-normal">Difference</th>
              <th className="pb-1 pl-3 font-normal">Why it differs</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((i) => {
              const d = editable ? diff(i.spareId, i.systemQty) : i.difference;
              return (
                <tr key={i.spareId} className="border-t border-border align-middle">
                  <td className="py-1.5 pr-2">
                    {i.spareName}
                    <span className="id block text-xs text-text-3">{i.spareCode}</span>
                  </td>
                  <td className="py-1.5 pr-2 text-small text-text-2">{i.whereKept ?? "—"}</td>
                  <td className="py-1.5 text-right tabular-nums">{i.systemQty}</td>
                  <td className="py-1.5 text-right">
                    {editable ? (
                      <input
                        aria-label={`Counted: ${i.spareName}`}
                        inputMode="numeric"
                        value={draft[i.spareId].counted}
                        onChange={(e) => setDraft((all) => ({ ...all, [i.spareId]: { ...all[i.spareId], counted: e.target.value } }))}
                        className={cn(inputClass, "ml-auto h-8 w-20 text-right tabular-nums")}
                      />
                    ) : (
                      <span className="tabular-nums">{i.counted ?? "—"}</span>
                    )}
                  </td>
                  <td className={cn("py-1.5 text-right tabular-nums", d ? "font-medium text-warning-ink" : "text-text-3")}>
                    {d === null ? "—" : d > 0 ? `+${d}` : d}
                  </td>
                  <td className="py-1.5 pl-3">
                    {editable ? (
                      d ? (
                        <input
                          aria-label={`Why ${i.spareName} differs`}
                          maxLength={200}
                          placeholder="Needed"
                          value={draft[i.spareId].reason}
                          onChange={(e) => setDraft((all) => ({ ...all, [i.spareId]: { ...all[i.spareId], reason: e.target.value } }))}
                          aria-invalid={!draft[i.spareId].reason.trim() ? true : undefined}
                          className={cn(inputClass, "h-8 min-w-48")}
                        />
                      ) : null
                    ) : (
                      <span className="text-small text-text-2">{i.reason ?? ""}</span>
                    )}
                  </td>
                </tr>
              );
            })}
            {shown.length === 0 && (
              <tr>
                <td colSpan={6} className="py-4 text-center text-text-2">
                  Nothing matches.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {editable && (
        <div className="flex flex-wrap items-center gap-2">
          <p className="mr-auto text-small text-text-2">{left === 0 ? "Everything is counted." : `${left} still to count. Save as you go.`}</p>
          <Button variant="secondary" loading={busy} onClick={() => start(async () => onNotice(await saveStockCount(count.id, lines())))}>
            <Save aria-hidden /> Save
          </Button>
          <Button loading={busy} disabled={left > 0} onClick={() => start(async () => onNotice(await finishStockCount(count.id, lines())))}>
            <ClipboardCheck aria-hidden /> Finish and correct the stock
          </Button>
        </div>
      )}
    </div>
  );
}
