"use client";

import { useTransition } from "react";
import { CircleCheck, ClipboardCheck, Hourglass, Star, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { StatusChip } from "@/components/ui/status-chip";
import { formatDate, formatTime } from "@/lib/dates";
import type { PoDetail } from "@/lib/purchase-orders-server";
import { askServiceCheck, markServiceReceived } from "@/lib/receipt-actions";
import { ProcurementFilesPanel } from "../procurement-files-panel";

type Notice = { error: string | null; success: string | null };

const RECEIVABLE = ["issued", "acknowledged", "part_received"];

/** A service PO (owner, 28-11-2026): nothing to stock. Once the vendor says
 *  the work is done, the Executive asks the requester to check it; after
 *  "Work done", the Executive marks it received and the request completes.
 *  "Not satisfactory" comes back here to get the vendor to fix it. */
export function ServiceSection({ po, canAct, timeZone, onNotice }: { po: PoDetail; canAct: boolean; timeZone: string; onNotice: (n: Notice) => void }) {
  const [busy, start] = useTransition();
  const when = (ts: string) => `${formatDate(ts, timeZone)} ${formatTime(ts, timeZone)}`;
  const latest = po.serviceChecks[0] ?? null;
  const open = RECEIVABLE.includes(po.status);
  const photos = po.files.filter((f) => f.kind === "photo");

  return (
    <div className="flex flex-col gap-3">
      {po.serviceChecks.length === 0 ? (
        <p className="text-small text-text-3">
          {open ? "When the vendor says the work is done, ask the requester to check it." : "The requester checks the work once the vendor has done it."}
        </p>
      ) : (
        <ol className="flex flex-col gap-2">
          {po.serviceChecks.map((c) => (
            <li key={c.id} className="flex flex-col gap-1 rounded-sm border border-border p-2.5">
              <span className="flex flex-wrap items-center gap-2">
                {c.status === "waiting" ? (
                  <StatusChip tone="info" icon={Hourglass}>
                    {`With ${po.requesterName} to check`}
                  </StatusChip>
                ) : c.status === "done" ? (
                  <StatusChip tone="success" icon={CircleCheck}>
                    Work done
                  </StatusChip>
                ) : (
                  <StatusChip tone="warning" icon={TriangleAlert}>
                    Not satisfactory
                  </StatusChip>
                )}
                <span className="text-small text-text-2">
                  Asked {when(c.askedAt)}
                  {c.answeredAt ? ` · answered ${when(c.answeredAt)}${c.answeredByName ? ` by ${c.answeredByName}` : ""}` : ""}
                </span>
              </span>
              {c.rating ? (
                <span className="flex items-center gap-0.5 text-small text-text-2" aria-label={`Rated ${c.rating} of 5`}>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <Star key={n} aria-hidden className={n <= (c.rating ?? 0) ? "size-3.5 fill-current text-warning" : "size-3.5 text-text-3"} />
                  ))}
                </span>
              ) : null}
              {c.remarks ? <p className="text-small text-text-2">“{c.remarks}”</p> : null}
            </li>
          ))}
        </ol>
      )}

      {photos.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <span className="text-xs font-medium text-text-2">Photos of the work</span>
          <ProcurementFilesPanel table="purchase_orders" recordId={po.id} files={photos} kinds={["photo"]} canAdd={false} photos />
        </div>
      )}

      {canAct && open && (
        <div className="flex flex-wrap gap-2">
          {latest?.status !== "waiting" && latest?.status !== "done" && (
            <Button size="sm" disabled={busy} onClick={() => start(async () => onNotice(await askServiceCheck(po.id)))}>
              <ClipboardCheck aria-hidden /> {latest ? "Ask the requester to check again" : "Ask the requester to check the work"}
            </Button>
          )}
          {latest?.status === "done" && (
            <Button size="sm" disabled={busy} onClick={() => start(async () => onNotice(await markServiceReceived(po.id)))}>
              <CircleCheck aria-hidden /> Mark as received
            </Button>
          )}
        </div>
      )}
      {latest?.status === "not_satisfactory" && canAct && open && (
        <p className="text-xs text-warning-ink">Get the vendor to put it right, then ask {po.requesterName} to check again.</p>
      )}
    </div>
  );
}
