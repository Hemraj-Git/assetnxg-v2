import { SideNav } from "@/components/field/SideNav";
import { getOrgContext } from "@/lib/auth";
import { fieldRole } from "@/lib/field";
import { loadBell } from "@/lib/notifications-server";
import { createClient } from "@/lib/supabase/server";
import { onComputerWithDesktop } from "./device-gate";
import { openWorkCounts } from "./work-counts";

/** The side menu for the field app on a desktop (hidden below 1024 px).
 *  Nothing for someone signed out, or an Admin (they use the desk). */
export async function DesktopRail() {
  const ctx = await getOrgContext();
  if (ctx.status !== "ok") return null;
  const role = fieldRole(ctx.roles);
  if (!role || (await onComputerWithDesktop())) return null;
  const supabase = await createClient({ orgId: ctx.brand.id });
  const purchasesOn = role !== "Guest" && ctx.modules.includes("procurement");
  const [bell, counts, waiting] = await Promise.all([
    loadBell(supabase, ctx.brand.id, ctx.user.id),
    openWorkCounts(supabase, ctx.brand.id, ctx.user.id),
    purchasesOn ? supabase.rpc("my_pending_approvals", { p_org: ctx.brand.id }) : Promise.resolve({ data: [] }),
  ]);
  return (
    <SideNav
      role={role}
      orgName={ctx.brand.name}
      unread={bell.unread}
      badges={counts}
      purchases={purchasesOn ? { waiting: (waiting.data ?? []).length } : null}
    />
  );
}

/** Keeps the space while the menu loads, so the page doesn't jump. */
export function DesktopRailPlaceholder() {
  return <div className="hidden h-dvh w-[248px] shrink-0 border-r border-border bg-surface lg:block" aria-hidden />;
}
