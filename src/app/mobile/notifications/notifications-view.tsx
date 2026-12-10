"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import {
  Bell,
  CalendarClock,
  CircleCheck,
  CircleX,
  ClipboardCheck,
  Inbox,
  LogOut,
  Package,
  PackageCheck,
  Phone,
  ShieldAlert,
  Stamp,
  TimerOff,
  Undo2,
  UserPlus,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import { ButtonLink, EmptyState, IdText, ScreenHeader, TextButton, type FieldRole } from "@/components/field";
import { fieldNotificationHref, timeAgo } from "@/lib/field";
import { markAllNotificationsRead, markNotificationsRead } from "@/lib/notification-actions";
import type { NotificationItem, NotificationType } from "@/lib/notifications";
import { cn } from "cn";

const ICON: Partial<Record<NotificationType, LucideIcon>> = {
  wo_assigned: Wrench,
  inspection_assigned: ClipboardCheck,
  auto_checkout: LogOut,
  vendor_handover: Phone,
  outside_repair_sent: Package,
  outside_repair_overdue: TimerOff,
  request_resolved: CircleCheck,
  request_closed: CircleX,
  request_raised: Inbox,
  due_today: CalendarClock,
  needs_assignee: UserPlus,
  contract_expiring: ShieldAlert,
  approval_requested: Stamp,
  approval_returned: Undo2,
  approval_rejected: CircleX,
  requisition_approved: CircleCheck,
  po_issued: PackageCheck,
  goods_received: PackageCheck,
};

export function NotificationsView({
  items,
  role,
  timeZone,
  backHref,
  backLabel,
}: {
  items: NotificationItem[];
  role: FieldRole;
  timeZone: string;
  backHref: string;
  backLabel: string;
}) {
  const router = useRouter();
  const [, start] = useTransition();
  // "x min ago" is worked out in the browser, after the first render.
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    const t = setTimeout(() => setNow(new Date()), 0);
    return () => clearTimeout(t);
  }, []);
  const fresh = items.filter((n) => !n.read);
  const earlier = items.filter((n) => n.read);

  function open(n: NotificationItem) {
    start(async () => {
      if (!n.read) await markNotificationsRead([n.id]);
      router.push(fieldNotificationHref(n, role));
    });
  }

  const item = (n: NotificationItem) => {
    const Icon = ICON[n.type] ?? Bell;
    return (
      <li key={n.id}>
        <button
          type="button"
          onClick={() => open(n)}
          className={cn(
            "flex w-full items-start gap-3 rounded-[14px] border px-3.5 py-3 text-left transition",
            n.read ? "border-border bg-surface" : "border-primary/30 bg-primary-weak/60",
          )}
        >
          <span className={cn("mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px]", n.read ? "bg-sunken text-text-2" : "bg-primary text-white")}>
            <Icon className="h-5 w-5" strokeWidth={2} aria-hidden />
          </span>
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="flex items-start gap-2">
              <span className="flex-1 text-base leading-snug font-semibold text-text">{n.title}</span>
              <span className="shrink-0 pt-0.5 text-sm text-text-2">{now ? timeAgo(n.createdAt, timeZone, now) : ""}</span>
            </span>
            {n.refNumber && !n.title.includes(n.refNumber) ? <IdText>{n.refNumber}</IdText> : null}
            {n.body ? <span className="text-[15px] leading-snug text-text-2">{n.body}</span> : null}
          </span>
          {!n.read ? <span className="mt-2 h-2.5 w-2.5 shrink-0 rounded-full bg-primary" aria-label="Unread" /> : null}
        </button>
      </li>
    );
  };

  return (
    <>
      <ScreenHeader kicker="Field Operations" title="Notifications" backHref={backHref} backLabel={backLabel} />
      <main className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4 [&>*]:shrink-0">
        {items.length === 0 ? (
          <EmptyState
            icon={Bell}
            title="No notifications yet"
            action={
              <ButtonLink href={backHref} block={false}>
                {backLabel}
              </ButtonLink>
            }
          >
            New assignments, inspections due and updates on your requests will show up here.
          </EmptyState>
        ) : (
          <>
            <div className="flex items-center justify-between">
              <span className="text-[15px] font-semibold text-text-2">{fresh.length ? `${fresh.length} unread` : "All read"}</span>
              {fresh.length ? <TextButton onClick={() => start(() => markAllNotificationsRead())}>Mark all as read</TextButton> : null}
            </div>
            {fresh.length ? (
              <section className="flex flex-col gap-2">
                <h2 className="m-0 text-[13px] font-bold tracking-[0.06em] text-text-2 uppercase">New</h2>
                <ul className="m-0 flex list-none flex-col gap-2 p-0">{fresh.map(item)}</ul>
              </section>
            ) : null}
            {earlier.length ? (
              <section className="flex flex-col gap-2">
                <h2 className="m-0 text-[13px] font-bold tracking-[0.06em] text-text-2 uppercase">Earlier</h2>
                <ul className="m-0 flex list-none flex-col gap-2 p-0">{earlier.map(item)}</ul>
              </section>
            ) : null}
          </>
        )}
      </main>
    </>
  );
}
