import Link from "next/link";
import { History } from "lucide-react";
import { PageBody, PageHeader } from "@/components/shell/page-header";
import { Button } from "@/components/ui/button";
import { Panel } from "@/components/ui/panel";
import { formatDate, formatTime } from "@/lib/dates";
import { staffTiles, waitingTiles, type DashInput } from "@/lib/procurement-dashboard";
import { formatCount } from "@/lib/table-params";
import { WaitingTiles } from "./waiting-tiles";

type Step = { id: string; at: string; summary: string; actorName: string | null; requisitionId: string; requisitionCode: string };

/** Overview for staff without a procurement role (owner, 02-12-2026): what
 *  waits for them, their own requests, and the latest steps on them. */
export function StaffOverview({ input, events, currency, timeZone }: { input: DashInput; events: readonly Step[]; currency: string; timeZone: string }) {
  const waiting = waitingTiles(input).filter((t) => t.count > 0);
  const total = waiting.reduce((s, t) => s + t.count, 0);
  return (
    <PageBody>
      <PageHeader
        title="Overview"
        description={total ? `${formatCount(total)} waiting for you` : "Nothing is waiting for you"}
        actions={
          <Button asChild>
            <Link href="/admin/procurement/requisitions?create=1">New requisition</Link>
          </Button>
        }
      />
      {waiting.length > 0 && (
        <section aria-label="Waiting for you" className="flex flex-col gap-3">
          <h2 className="text-card-title">Waiting for you</h2>
          <WaitingTiles tiles={waiting} currency={currency} />
        </section>
      )}
      <section aria-label="Your requests" className="flex flex-col gap-3">
        <h2 className="text-card-title">Your requests</h2>
        <WaitingTiles tiles={staffTiles(input)} currency={currency} />
      </section>
      <LatestSteps events={events} timeZone={timeZone} />
    </PageBody>
  );
}

/** The latest steps on the requisitions this person can see. */
export function LatestSteps({ events, timeZone }: { events: readonly Step[]; timeZone: string }) {
  return (
    <Panel title="Latest steps" action={<History aria-hidden className="size-4 text-text-3" />}>
      {events.length === 0 ? (
        <p className="text-small text-text-3">Nothing recorded yet.</p>
      ) : (
        <ol className="flex flex-col divide-y divide-border">
          {events.map((e) => (
            <li key={e.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 py-2 text-cell first:pt-0 last:pb-0">
              <Link href={`/admin/procurement/requisitions?view=all&open=${e.requisitionId}`} className="id">
                {e.requisitionCode || "—"}
              </Link>
              <span className="min-w-0 flex-1 text-text">{e.summary}</span>
              <span className="text-xs text-text-3 tabular-nums">
                {formatDate(e.at, timeZone)} {formatTime(e.at, timeZone)}
                {e.actorName ? ` · ${e.actorName}` : ""}
              </span>
            </li>
          ))}
        </ol>
      )}
    </Panel>
  );
}
