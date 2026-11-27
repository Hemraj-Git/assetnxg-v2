"use client";

import { useState, useTransition } from "react";
import { HandHelping } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { DateField } from "@/components/ui/date-field";
import { inputClass } from "@/components/ui/field";
import { formatDate, formatTime } from "@/lib/dates";
import type { PoDetail } from "@/lib/purchase-orders-server";
import { issueToRequester, type IssueLineInput } from "@/lib/receipt-actions";
import { cn } from "cn";

type Notice = { error: string | null; success: string | null };

/** Buildings and rooms, for equipment that becomes an asset when issued. */
export type Places = {
  buildings: { id: string; name: string }[];
  rooms: { id: string; code: string; name: string; buildingId: string }[];
};

type Equip = { buildingId: string; roomId: string; serials: string; installedOn: string };

/** Issue goods to the requester (owner's workflow, 24-11 and 27-11-2026):
 *  out of the inventory, recorded against the requisition, up to what has
 *  been added to the inventory and not yet issued. Equipment becomes an
 *  asset in the room it goes to, one per unit. */
export function IssueSection({
  po,
  canIssue,
  places,
  today,
  timeZone,
  onNotice,
}: {
  po: PoDetail;
  canIssue: boolean;
  places: Places;
  /** Today, DD-MM-YYYY. */
  today: string;
  timeZone: string;
  onNotice: (n: Notice) => void;
}) {
  const left = (l: PoDetail["issueLines"][number]) => Math.max(0, l.stocked - l.issued);
  const awaiting = po.issueLines.reduce((n, l) => n + l.awaitingInventory, 0);
  const [qty, setQty] = useState<Record<string, string>>(() => Object.fromEntries(po.issueLines.map((l) => [l.requisitionItemId, String(left(l) || "")])));
  const [equip, setEquip] = useState<Record<string, Equip>>(() =>
    Object.fromEntries(po.issueLines.filter((l) => l.isEquipment).map((l) => [l.requisitionItemId, { buildingId: "", roomId: "", serials: "", installedOn: today }])),
  );
  const [note, setNote] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [busy, start] = useTransition();
  const when = (ts: string) => `${formatDate(ts, timeZone)} ${formatTime(ts, timeZone)}`;
  const anyLeft = po.issueLines.some((l) => left(l) > 0);
  const open = canIssue && po.requisitionStatus === "ordered" && anyLeft;
  const setE = (id: string, patch: Partial<Equip>) => setEquip((e) => ({ ...e, [id]: { ...e[id], ...patch } }));
  const giving = po.issueLines.filter((l) => left(l) > 0 && Number(qty[l.requisitionItemId] || 0) > 0);

  const issue = () =>
    start(async () => {
      const lines: IssueLineInput[] = po.issueLines
        .filter((l) => left(l) > 0)
        .map((l) => {
          const base = { requisitionItemId: l.requisitionItemId, quantity: qty[l.requisitionItemId] ?? "" };
          const e = equip[l.requisitionItemId];
          if (!l.isEquipment || !e) return base;
          return {
            ...base,
            roomId: e.roomId || null,
            serials: e.serials
              .split(/[\n,]/)
              .map((x) => x.trim())
              .filter(Boolean),
            installedOn: e.installedOn,
          };
        });
      const r = await issueToRequester(po.requisitionId, lines, note);
      onNotice(r);
      setConfirming(false);
      if (!r.error) setNote("");
    });

  return (
    <div className="flex flex-col gap-3">
      <table className="w-full text-cell">
        <thead className="text-left text-xs text-text-3">
          <tr>
            <th className="pb-1 font-normal">Item</th>
            <th className="pb-1 text-right font-normal">In inventory</th>
            <th className="pb-1 text-right font-normal">Issued</th>
            {open && <th className="pb-1 text-right font-normal">Give now</th>}
          </tr>
        </thead>
        <tbody>
          {po.issueLines.map((l) => (
            <tr key={l.requisitionItemId} className="border-t border-border align-middle">
              <td className="py-1.5 pr-2">
                {l.description} <span className="text-text-3">{l.unit}</span>
                {l.isEquipment && <span className="block text-xs text-text-3">Equipment: each unit becomes an asset</span>}
              </td>
              <td className="py-1.5 text-right tabular-nums">
                {l.stocked}
                {l.awaitingInventory > 0 && <span className="block text-xs text-warning-ink">+{l.awaitingInventory} to add</span>}
              </td>
              <td className="py-1.5 text-right tabular-nums">{l.issued}</td>
              {open && (
                <td className="py-1.5 pl-2 text-right">
                  {left(l) > 0 ? (
                    <input
                      aria-label={`${l.description}: how many to give now`}
                      inputMode="numeric"
                      value={qty[l.requisitionItemId] ?? ""}
                      onChange={(e) => setQty((q) => ({ ...q, [l.requisitionItemId]: e.target.value }))}
                      className={cn(inputClass, "ml-auto w-20 text-right tabular-nums")}
                    />
                  ) : (
                    <span className="text-text-3">—</span>
                  )}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>

      {open &&
        po.issueLines
          .filter((l) => l.isEquipment && left(l) > 0 && Number(qty[l.requisitionItemId] || 0) > 0)
          .map((l) => {
            const e = equip[l.requisitionItemId];
            const rooms = places.rooms.filter((r) => r.buildingId === e.buildingId);
            return (
              <fieldset key={l.requisitionItemId} className="flex flex-col gap-3 rounded-sm border border-border p-3">
                <legend className="px-1 text-[13px] font-medium">Where does {l.description} go?</legend>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="flex flex-col gap-1.5 text-[13px] font-medium">
                    Building or block
                    <select value={e.buildingId} onChange={(x) => setE(l.requisitionItemId, { buildingId: x.target.value, roomId: "" })} className={cn(inputClass, "font-normal")}>
                      <option value="">Choose…</option>
                      {places.buildings.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="flex flex-col gap-1.5 text-[13px] font-medium">
                    Room or area
                    <select
                      value={e.roomId}
                      disabled={!e.buildingId}
                      onChange={(x) => setE(l.requisitionItemId, { roomId: x.target.value })}
                      className={cn(inputClass, "font-normal disabled:opacity-60")}
                    >
                      <option value="">{e.buildingId ? "Choose…" : "Choose a building first"}</option>
                      {rooms.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name} · {r.code}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="flex flex-col gap-1.5 text-[13px] font-medium">
                    <span>
                      Serial numbers <span className="text-xs font-normal text-text-3">(optional, one per unit)</span>
                    </span>
                    <textarea
                      rows={2}
                      maxLength={2000}
                      value={e.serials}
                      placeholder="One per line, or separated by commas"
                      onChange={(x) => setE(l.requisitionItemId, { serials: x.target.value })}
                      className={cn(inputClass, "h-auto py-2 font-normal")}
                    />
                  </label>
                  <DateField label="Installed on" name={`inst-${l.requisitionItemId}`} value={e.installedOn} onChange={(v) => setE(l.requisitionItemId, { installedOn: v })} />
                </div>
                <p className="text-xs text-text-3">Each unit becomes an asset in that room, with the item&apos;s details, extra fields and warranty. It leaves the stock.</p>
              </fieldset>
            );
          })}

      {po.issues.length > 0 && (
        <ul className="flex flex-col gap-1 text-small text-text-2">
          {po.issues.map((i) => (
            <li key={i.id}>
              <span className="id">{i.code}</span> · {when(i.issuedAt)}
              {i.issuedByName ? ` · ${i.issuedByName}` : ""}:{" "}
              {i.lines.map((l) => `${l.quantity} ${l.unit} ${l.description}${l.assetCodes.length ? ` (as ${l.assetCodes.join(", ")})` : ""}`).join(", ")}
            </li>
          ))}
        </ul>
      )}

      {awaiting > 0 && (
        <p className="text-small text-warning-ink">
          {awaiting} received {awaiting === 1 ? "item isn't" : "items aren't"} in the inventory yet. Add {awaiting === 1 ? "it" : "them"} from the delivery above, then issue.
        </p>
      )}

      {open ? (
        <div className="flex flex-col gap-2">
          <input aria-label="Note (optional)" placeholder="Note (optional), e.g. who collected it" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} className={inputClass} />
          <Button className="w-fit" disabled={busy || giving.length === 0} onClick={() => setConfirming(true)}>
            <HandHelping aria-hidden /> Issue to {po.requesterName}
          </Button>
        </div>
      ) : (
        <p className="text-small text-text-3">
          {po.requisitionStatus === "completed"
            ? "Everything received has been issued. The request is completed."
            : anyLeft
              ? "The Procurement Executive issues these to the requester."
              : "Nothing in the inventory is waiting to be issued."}
        </p>
      )}

      <ConfirmDialog
        open={confirming}
        onOpenChange={(o) => !o && !busy && setConfirming(false)}
        title={`Issue to ${po.requesterName}?`}
        description={`${giving.map((l) => `${qty[l.requisitionItemId]} ${l.unit} ${l.description}`).join(", ")}. It leaves the inventory and can't be undone; ${po.requesterName} is told it is ready to collect.`}
        confirmLabel="Issue"
        tone="primary"
        pending={busy}
        onConfirm={issue}
      />
    </div>
  );
}
