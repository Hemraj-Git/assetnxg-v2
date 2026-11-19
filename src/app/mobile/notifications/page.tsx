import type { Metadata } from "next";
import { Suspense } from "react";
import { homeTab, TAB_HREF } from "@/lib/field";
import { loadBell } from "@/lib/notifications-server";
import { requireField } from "../field-context";
import { FieldSkeleton } from "../field-skeleton";
import { LiveRefresh } from "../live-refresh";
import { NotificationsView } from "./notifications-view";

export const metadata: Metadata = { title: "Notifications" };

// Notifications (v1 field app): unread first ("New"), then "Earlier"; opening
// one marks it read and goes to what it is about.
export default function NotificationsPage() {
  return (
    <Suspense fallback={<FieldSkeleton />}>
      <Notifications />
    </Suspense>
  );
}

async function Notifications() {
  const { ctx, supabase, role } = await requireField({ next: "/mobile/notifications" });
  const bell = await loadBell(supabase, ctx.brand.id, ctx.user.id);
  const home = homeTab(role);
  return (
    <>
      <NotificationsView items={bell.items} role={role} timeZone={ctx.timeZone} backHref={TAB_HREF[home]} backLabel={`Back to ${home.toLowerCase()}`} />
      <LiveRefresh userId={ctx.user.id} orgId={ctx.brand.id} />
    </>
  );
}
