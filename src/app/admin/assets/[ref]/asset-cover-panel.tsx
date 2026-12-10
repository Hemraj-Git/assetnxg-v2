"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { PauseCircle, Plus, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { KIND_LABEL, currentCover } from "@/lib/contracts";
import { formatDate } from "@/lib/dates";
import { ContractStateChip, contractDaysText } from "../../contracts/contract-chip";
import { setNotRenewing } from "../../contracts/actions";
import { ContractDialog, type ContractDialogMode, type ContractRefs } from "../../contracts/contract-dialog";
import type { ContractRow } from "../../contracts/contracts-table";

/** Asset page · Warranty and AMC: the current warranty and AMC with days
 *  left, the history, and Add / Renew (one contract can cover many assets). */
export function AssetCoverPanel({
  assetId,
  contracts,
  refs,
  today,
  readOnly = false,
}: {
  assetId: string;
  contracts: ContractRow[];
  refs: ContractRefs;
  today: string;
  /** No Add, Renew or Not renewing (owner, 10-12-2026: assets read only for the inventory keepers). */
  readOnly?: boolean;
}) {
  const [dialog, setDialog] = useState<ContractDialogMode | null>(null);
  const [busy, startTransition] = useTransition();
  // Owner, 10-12-2026: a warranty or AMC that won't be renewed is marked so
  // here too, not only on Warranty & AMC; its reminders then stop.
  const notRenewing = (c: ContractRow) =>
    startTransition(async () => {
      const r = await setNotRenewing(c.id, !c.notRenewing);
      if (r.error) toast.error(r.error);
      else if (r.success) toast.success(r.success);
    });
  const cover = currentCover(contracts, today);
  const current = [cover.warranty, cover.maintenance].filter((c): c is ContractRow => Boolean(c));
  const others = contracts
    .filter((c) => !current.includes(c))
    .sort((a, b) => b.endsOn.localeCompare(a.endsOn));

  return (
    <section className="flex flex-col gap-3 rounded-md border border-border bg-surface p-5 max-sm:p-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-card-title">Warranty and AMC</h2>
        {!readOnly && (
          <Button variant="secondary" size="sm" onClick={() => setDialog({ mode: "new", assetIds: [assetId] })}>
            <Plus aria-hidden /> Add
          </Button>
        )}
      </div>

      {current.length === 0 ? (
        readOnly ? (
          <p className="text-small text-text-2">No warranty or AMC recorded.</p>
        ) : (
          <p className="text-small text-text-2">
            No warranty or AMC recorded. Add one here, or on <Link href="/admin/contracts">Warranty &amp; AMC</Link> to
            cover several assets at once.
          </p>
        )
      ) : (
        <ul className="flex flex-col gap-3">
          {current.map((c) => (
            <li key={c.id} className="flex flex-col gap-1.5 rounded-sm border border-border p-3">
              <div className="flex items-start justify-between gap-2">
                <span className="flex min-w-0 flex-col">
                  <span className="text-[13.5px] font-medium">
                    {KIND_LABEL[c.kind]}
                    {c.vendorName ? ` · ${c.vendorName}` : ""}
                  </span>
                  <span className="text-small text-text-3 tabular-nums">
                    {formatDate(c.startsOn)} – {formatDate(c.endsOn)}
                  </span>
                </span>
                <ContractStateChip state={c.state} />
              </div>
              <span className="text-small text-text-2">
                {[contractDaysText(c.state, c.daysLeft), c.assetIds.length > 1 ? `covers ${c.assetIds.length} assets` : "", c.code]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
              {!readOnly && !c.renewedById && (c.state === "ends_soon" || c.state === "ended" || c.state === "not_renewing") && (
                <span className="flex flex-wrap gap-2">
                  {c.state !== "not_renewing" && (
                    <Button variant="secondary" size="sm" onClick={() => setDialog({ mode: "renew", contract: c })}>
                      <RefreshCw aria-hidden /> Renew
                    </Button>
                  )}
                  <Button variant="ghost" size="sm" disabled={busy} onClick={() => notRenewing(c)}>
                    <PauseCircle aria-hidden /> {c.notRenewing ? "Will renew after all" : "Not renewing"}
                  </Button>
                </span>
              )}
            </li>
          ))}
        </ul>
      )}

      {others.length > 0 && (
        <details className="text-small">
          <summary className="cursor-pointer text-text-2">Earlier and later contracts ({others.length})</summary>
          <ul className="mt-2 flex flex-col gap-1">
            {others.map((c) => (
              <li key={c.id} className="flex justify-between gap-2 text-text-2">
                <span>
                  {c.code} · {KIND_LABEL[c.kind]} · {formatDate(c.startsOn)} – {formatDate(c.endsOn)}
                </span>
                <ContractStateChip state={c.state} />
              </li>
            ))}
          </ul>
        </details>
      )}

      {dialog && (
        <ContractDialog
          dialog={dialog}
          refs={refs}
          onClose={() => setDialog(null)}
          onDone={(message) => {
            setDialog(null);
            toast.success(message);
          }}
        />
      )}
    </section>
  );
}
