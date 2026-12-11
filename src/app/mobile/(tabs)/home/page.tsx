import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, ClipboardCheck, DoorOpen, Inbox, ScanLine, ShoppingCart, type LucideIcon } from "lucide-react";
import { Card, CardTitle } from "@/components/field";
import { formatDate, todayIso } from "@/lib/dates";
import { cn } from "cn";
import { myPendingApprovals } from "@/lib/approvals-server";
import { requireField } from "../../field-context";

export const metadata: Metadata = { title: "Home" };

// Home (owner, 02-12-2026) for Faculty and the procurement roles: scan, check
// in, report a problem, purchase requests and the inspections given to them.
// "Active in: <room>" with Check out is above it, on every tab. Technicians
// and Housekeeping keep Tasks and Cleaning as their home.
export default async function HomePage() {
  const { ctx, supabase } = await requireField({ tab: "Home", next: "/mobile/home" });
  const requests = ctx.modules.includes("maintenance") || ctx.modules.includes("housekeeping");
  const purchases = ctx.modules.includes("procurement");
  const inspections = ctx.modules.includes("inspections");
  const [waiting, due] = await Promise.all([
    purchases ? myPendingApprovals(ctx.brand.id).then((data) => ({ data }), () => ({ data: [] })) : Promise.resolve({ data: [] }),
    inspections
      ? supabase
          .from("inspections")
          .select("id, title, due_on, status")
          .eq("organization_id", ctx.brand.id)
          .eq("assigned_to", ctx.user.id)
          .in("status", ["scheduled", "in_progress"])
          .order("due_on")
          .limit(5)
      : Promise.resolve({ data: [] }),
  ]);
  const count = (waiting.data ?? []).length;
  const today = todayIso(ctx.timeZone);

  return (
    <div className="flex flex-col gap-3 p-4">
      <h1 className="sr-only">Home</h1>
      <Action href="/mobile/scan" icon={ScanLine} label="Scan a QR code" detail="A room or an asset" strong />
      <Action href="/mobile/pick?what=room" icon={DoorOpen} label="Room check-in" detail="Scan the door, or pick the room" />
      {requests ? <Action href="/mobile/requests/new" icon={Inbox} label="Service request" detail="Report a problem" /> : null}
      {purchases ? (
        <Action href="/mobile/purchases" icon={ShoppingCart} label="Purchase requests" detail={count ? `${count} waiting for you` : "Ask for something, and follow it"} alert={count > 0} />
      ) : null}
      {(due.data ?? []).length > 0 ? (
        <Card className="gap-1">
          <CardTitle as="h2">Your inspections</CardTitle>
          <ul className="m-0 flex list-none flex-col p-0">
            {(due.data ?? []).map((i) => (
              <li key={i.id} className="border-b border-border last:border-b-0">
                <Link href={`/mobile/inspections/${i.id}`} className="flex min-h-14 items-center gap-3 text-text no-underline">
                  <ClipboardCheck className="h-5 w-5 shrink-0 text-inspection" strokeWidth={2} aria-hidden />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-base font-semibold">{i.title}</span>
                    <span className={cn("text-sm", i.due_on && i.due_on < today ? "font-semibold text-danger" : "text-text-2")}>{i.due_on ? `Due ${formatDate(i.due_on)}` : "No date set"}</span>
                  </span>
                  <ChevronRight className="h-5 w-5 shrink-0 text-text-2" strokeWidth={2} aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
    </div>
  );
}

function Action({ href, icon: Icon, label, detail, strong = false, alert = false }: { href: string; icon: LucideIcon; label: string; detail: string; strong?: boolean; alert?: boolean }) {
  return (
    <Link href={href} className="flex min-h-[72px] items-center gap-3.5 rounded-[14px] border border-border bg-surface px-4 py-3 text-text no-underline shadow-1 hover:border-border-strong">
      <span className={cn("flex h-11 w-11 shrink-0 items-center justify-center rounded-xl", strong ? "bg-primary text-on-primary" : "bg-primary-weak text-primary")}>
        <Icon className="h-6 w-6" strokeWidth={2} aria-hidden />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-[17px] font-semibold">{label}</span>
        <span className={cn("text-[15px]", alert ? "font-semibold text-primary-ink" : "text-text-2")}>{detail}</span>
      </span>
      <ChevronRight className="h-5 w-5 shrink-0 text-text-2" strokeWidth={2} aria-hidden />
    </Link>
  );
}
