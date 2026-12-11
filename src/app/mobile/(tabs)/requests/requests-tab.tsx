"use client";

import { useState } from "react";
import { Inbox, Plus } from "lucide-react";
import { ButtonLink, EmptyState, RequestRow, RequestStatusPill } from "@/components/field";
import { formatDate } from "@/lib/dates";
import { slaBreached, slaText, type RequestStatus } from "@/lib/service-requests";
import { useTabData } from "../tab-data";
import { TabError, TabLoading } from "../tab-states";

/** My requests (v1 field app), kept in the browser (TanStack Query). */
export function RequestsTab({
  orgId,
  timeZone,
  guest,
  canRaise,
  renderedAt,
}: {
  orgId: string;
  timeZone: string;
  guest: boolean;
  canRaise: boolean;
  renderedAt: number;
}) {
  const { data, error, refetch } = useTabData(orgId, "requests", renderedAt);
  const [now] = useState(() => new Date());
  if (error && !data) return <TabError retry={() => void refetch()} />;
  if (!data) return <TabLoading />;
  const list = data.rows;

  return (
    <div className="flex flex-col gap-4 p-4">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h1 className="m-0 text-[26px] leading-tight font-bold">Requests</h1>
          <p className="m-0 text-base text-text-2">{guest ? "What you've reported" : "What you've raised"}</p>
        </div>
      </div>
      {canRaise ? (
        <ButtonLink href="/mobile/requests/new" icon={Plus}>
          New request
        </ButtonLink>
      ) : null}
      {list.length === 0 ? (
        <EmptyState icon={Inbox} title="No requests yet">
          Report a problem from here, or scan the QR code on a room door or an asset.
        </EmptyState>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-3 p-0" aria-label="My requests">
          {list.map((r) => {
            const status = r.status as RequestStatus;
            return (
              <li key={r.id}>
                <RequestRow
                  id={r.code}
                  status={<RequestStatusPill value={status} />}
                  title={r.title}
                  location={r.place || undefined}
                  sla={
                    slaText(r.dueAt, status, now)
                      ? { text: slaText(r.dueAt, status, now), overdue: slaBreached(r.dueAt, status, now) }
                      : { text: `Raised ${formatDate(r.createdAt, timeZone)}` }
                  }
                  href={`/mobile/requests/${r.id}`}
                />
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
