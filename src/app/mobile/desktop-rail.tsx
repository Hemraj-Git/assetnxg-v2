import { SideNav } from "@/components/field/SideNav";
import { getOrgContext } from "@/lib/auth";
import { fieldRole } from "@/lib/field";
import { myPendingApprovals } from "@/lib/approvals-server";
import { loadMyBell } from "@/lib/notifications-server";
import { onComputerWithDesktop } from "./device-gate";
import { myOpenWorkCounts } from "./work-counts";

/** The side menu for the field app on a desktop (hidden below 1024 px).
 *  Nothing for someone signed out, or an Admin (they use the desk). */
export async function DesktopRail() {
  const ctx = await getOrgContext();
  if (ctx.status !== "ok") return null;
  const role = fieldRole(ctx.roles);
  if (!role || (await onComputerWithDesktop())) return null;
  const purchasesOn = role !== "Guest" && ctx.modules.includes("procurement");
  // Shared with the tab frame in the same request (React cache), so a phone
  // that never shows this menu doesn't pay for it twice.
  const [bell, counts, waiting] = await Promise.all([
    loadMyBell(ctx.brand.id, ctx.user.id),
    myOpenWorkCounts(ctx.brand.id, ctx.user.id),
    // A badge that can't be counted shows none rather than breaking the menu.
    purchasesOn ? myPendingApprovals(ctx.brand.id).catch(() => []) : Promise.resolve([]),
  ]);
  return (
    <SideNav
      role={role}
      orgName={ctx.brand.name}
      unread={bell.unread}
      badges={counts}
      purchases={purchasesOn ? { waiting: waiting.length } : null}
    />
  );
}

/** Keeps the space while the menu loads, so the page doesn't jump. */
export function DesktopRailPlaceholder() {
  return <div className="hidden h-dvh w-[248px] shrink-0 border-r border-border bg-surface lg:block" aria-hidden />;
}
