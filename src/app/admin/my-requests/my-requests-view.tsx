"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Inbox, Plus } from "lucide-react";
import { PriorityPill, RequestStatusPill } from "@/components/field";
import { TableMessage } from "@/components/data-table/table-message";
import { Button } from "@/components/ui/button";
import { DetailDrawer, DrawerBody, DrawerFacts, DrawerHeader, DrawerSection } from "@/components/ui/detail-drawer";
import { NoticeToast } from "@/components/ui/notice-toast";
import type { Step } from "@/lib/field-requests";
import { REQUEST_KIND_LABEL, type RequestKind, type RequestStatus } from "@/lib/service-requests";
import { cn } from "cn";
import { NewRequestDialog } from "./new-request-dialog";

export type MyRequest = {
  id: string;
  code: string;
  title: string;
  place: string;
  status: RequestStatus;
  priority: string;
  raised: string;
  sla: string | null;
  late: boolean;
};

export type MyRequestDetail = MyRequest & {
  kind: RequestKind;
  description: string;
  raisedAt: string;
  equipment: string | null;
  photos: string[];
  steps: Step[];
};

type Notice = { error: string | null; success: string | null };

export function MyRequestsView({ rows, open, create, kinds }: { rows: MyRequest[]; open: MyRequestDetail | null; create: boolean; kinds: ("maintenance" | "housekeeping")[] }) {
  const router = useRouter();
  const [notice, setNotice] = useState<Notice>({ error: null, success: null });
  const [raising, setRaising] = useState(false);
  // ?create=1 opens the empty form; closing it takes that out of the address.
  const [createClosed, setCreateClosed] = useState(false);
  if (!create && createClosed) setCreateClosed(false);
  const [, start] = useTransition();

  const go = (id: string | null) => start(() => router.replace(`/admin/my-requests${id ? `?open=${id}` : ""}`, { scroll: false }));
  const close = () => {
    setRaising(false);
    if (create) setCreateClosed(true);
  };
  const th = "border-b border-border px-3 py-2 text-left text-[12.5px] font-medium whitespace-nowrap text-text-2";
  const td = "border-b border-border px-3 py-2.5 align-top";

  return (
    <>
      <NoticeToast notice={notice} />
      <div className="flex justify-end">
        <Button onClick={() => setRaising(true)}>
          <Plus aria-hidden /> New request
        </Button>
      </div>
      {rows.length === 0 ? (
        <div className="rounded-md border border-border bg-surface">
          <TableMessage icon={Inbox}>You haven&apos;t raised a request yet.</TableMessage>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-md border border-border bg-surface">
          <table className="w-full border-separate border-spacing-0 text-cell">
            <thead>
              <tr>
                <th scope="col" className={th}>Number</th>
                <th scope="col" className={th}>Problem</th>
                <th scope="col" className={cn(th, "max-md:hidden")}>Priority</th>
                <th scope="col" className={cn(th, "max-md:hidden")}>Raised</th>
                <th scope="col" className={th}>Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className={cn("hover:bg-row-hover", open?.id === r.id && "bg-primary-weak")}>
                  <td className={cn(td, "whitespace-nowrap")}>
                    <button type="button" className="id underline-offset-2 hover:underline" onClick={() => go(open?.id === r.id ? null : r.id)}>
                      {r.code}
                    </button>
                  </td>
                  <td className={td}>
                    <button type="button" className="text-left font-medium" onClick={() => go(open?.id === r.id ? null : r.id)}>
                      {r.title}
                    </button>
                    <span className="block text-small text-text-3">{r.place}</span>
                    {r.sla && <span className={cn("block text-small", r.late ? "font-medium text-danger-ink" : "text-text-2")}>{r.sla}</span>}
                  </td>
                  <td className={cn(td, "max-md:hidden")}>
                    <PriorityPill value={r.priority} />
                  </td>
                  <td className={cn(td, "whitespace-nowrap text-text-2 tabular-nums max-md:hidden")}>{r.raised}</td>
                  <td className={td}>
                    <RequestStatusPill value={r.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <DetailDrawer open={open !== null} onOpenChange={(o) => !o && go(null)} width={480}>
        {open && (
          <>
            <DrawerHeader
              id={open.code}
              title={open.title}
              chips={
                <>
                  <RequestStatusPill value={open.status} />
                  <PriorityPill value={open.priority} />
                </>
              }
            />
            <DrawerBody>
              <DrawerSection title="Request">
                <DrawerFacts
                  items={[
                    { label: "Type", value: REQUEST_KIND_LABEL[open.kind] },
                    { label: "Room", value: open.place },
                    ...(open.equipment ? [{ label: "Equipment", value: open.equipment }] : []),
                    { label: "Raised", value: open.raisedAt },
                    ...(open.sla ? [{ label: "Deadline", value: open.sla }] : []),
                    { label: "What's wrong", value: <span className="whitespace-pre-line">{open.description}</span> },
                  ]}
                />
              </DrawerSection>
              {open.photos.length > 0 && (
                <DrawerSection title="Photos">
                  <div className="flex flex-wrap gap-2">
                    {open.photos.map((p) => (
                      <a key={p} href={p} target="_blank" rel="noreferrer" aria-label="Open the photo">
                        {/* eslint-disable-next-line @next/next/no-img-element -- an uploaded photo behind a signed link */}
                        <img src={p} alt="" className="size-24 rounded-md object-cover" />
                      </a>
                    ))}
                  </div>
                </DrawerSection>
              )}
              <DrawerSection title="Progress">
                <ol className="flex flex-col gap-2 border-l border-border pl-3 text-cell">
                  {open.steps.map((s) => (
                    <li key={s.title} className="relative">
                      <span aria-hidden className={cn("absolute top-1.5 -left-[17px] size-2 rounded-full", s.state === "done" ? "bg-success" : s.state === "current" ? "bg-primary" : "bg-border-strong")} />
                      <span className={cn("block", s.state === "upcoming" ? "text-text-3" : "text-text", s.state === "current" && "font-medium")}>
                        {s.title}
                        {s.state === "current" && <span className="sr-only"> (now)</span>}
                      </span>
                      {s.detail && <span className="block text-xs text-text-3">{s.detail}</span>}
                    </li>
                  ))}
                </ol>
              </DrawerSection>
            </DrawerBody>
          </>
        )}
      </DetailDrawer>

      {(raising || (create && !createClosed)) && (
        <NewRequestDialog
          kinds={kinds}
          onClose={() => {
            close();
            if (create) go(null);
          }}
          onDone={(r) => {
            close();
            setNotice(r.note ? { error: r.note, success: null } : { error: null, success: `${r.code} raised. The facility team has been told.` });
            go(r.id);
          }}
        />
      )}
    </>
  );
}
