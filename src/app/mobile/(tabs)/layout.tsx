import { Suspense } from "react";
import { AppBar, BottomNav } from "@/components/field";
import { formatTime } from "@/lib/dates";
import { loadBell } from "@/lib/notifications-server";
import { requireField } from "../field-context";
import { FieldSkeleton } from "../field-skeleton";
import { LiveRefresh } from "../live-refresh";
import { openWorkCounts } from "../work-counts";
import { CheckedInBanner } from "./checked-in-banner";
import { DoneToast } from "./done-toast";
import { OnlineBanner } from "./online-banner";

// The frame of the tab screens (v1 field app): top bar with the role and the
// bell, "Active in" while checked in to a room, the content, the bottom bar.
// On a desktop the side menu (../desktop-rail) takes the top and bottom bars' place.
export default function TabsLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<FieldSkeleton />}>
      <Chrome>{children}</Chrome>
    </Suspense>
  );
}

async function Chrome({ children }: { children: React.ReactNode }) {
  const { ctx, supabase, role } = await requireField();
  const [bell, open, counts] = await Promise.all([
    loadBell(supabase, ctx.brand.id, ctx.user.id),
    supabase
      .from("room_access_logs")
      .select("checked_in_at, room_id")
      .eq("organization_id", ctx.brand.id)
      .eq("user_id", ctx.user.id)
      .is("checked_out_at", null)
      .maybeSingle(),
    openWorkCounts(supabase, ctx.brand.id, ctx.user.id),
  ]);
  const room = open.data ? await supabase.from("rooms").select("name").eq("id", open.data.room_id).maybeSingle() : null;

  return (
    <>
      <div className="shrink-0 lg:hidden">
        <AppBar role={role} unread={bell.unread} />
      </div>
      <OnlineBanner />
      {open.data && <CheckedInBanner room={room?.data?.name ?? "a room"} since={formatTime(open.data.checked_in_at, ctx.timeZone)} />}
      <main className="min-h-0 flex-1 overflow-y-auto">{children}</main>
      <div className="shrink-0 lg:hidden">
        <BottomNav role={role} badges={counts} />
      </div>
      <DoneToast />
      <LiveRefresh userId={ctx.user.id} orgId={ctx.brand.id} />
    </>
  );
}
