import { formatDate, previousIsoDate, todayIso } from "@/lib/dates";
import type { Database } from "@/lib/supabase/database.types";

// The field app (/mobile): who sees which tabs (01 "Two apps in one"). Pure,
// so server pages and the bottom bar agree.

type AppRole = Database["public"]["Enums"]["app_role"];

export type FieldRole = "Technician" | "Housekeeping" | "Faculty" | "Guest";
export type FieldTab = "Home" | "Tasks" | "Cleaning" | "Inspections" | "Scan" | "Requests" | "Profile";

/**
 * A membership's field role. Admins use the desk (null). Technician comes
 * first, then Housekeeping; any other staff role (faculty, procurement roles,
 * dean…) works like Faculty: a home, inspections and requests. Guest only as guest.
 */
export function fieldRole(roles: readonly AppRole[]): FieldRole | null {
  if (roles.includes("admin")) return null;
  if (roles.includes("technician")) return "Technician";
  if (roles.includes("housekeeping")) return "Housekeeping";
  if (roles.some((r) => r !== "guest")) return "Faculty";
  return "Guest";
}

/** At most five items, Scan in the centre: the role's own work on the left,
 *  Requests and Profile on the right; a guest has Requests on the left. */
export function tabsForRole(role: FieldRole): { left: FieldTab[]; right: FieldTab[] } {
  switch (role) {
    case "Technician":
      return { left: ["Tasks", "Inspections"], right: ["Requests", "Profile"] };
    case "Housekeeping":
      return { left: ["Cleaning", "Inspections"], right: ["Requests", "Profile"] };
    case "Faculty":
      return { left: ["Home", "Inspections"], right: ["Requests", "Profile"] };
    case "Guest":
      return { left: ["Requests"], right: ["Profile"] };
  }
}

export const homeTab = (role: FieldRole): FieldTab =>
  role === "Technician" ? "Tasks" : role === "Housekeeping" ? "Cleaning" : role === "Faculty" ? "Home" : "Scan";

/** Every tab has its own address, so a reload or a link lands on it. */
export const TAB_HREF: Record<FieldTab, string> = {
  Home: "/mobile/home",
  Tasks: "/mobile/tasks",
  Cleaning: "/mobile/cleaning",
  Inspections: "/mobile/inspections",
  Scan: "/mobile/scan",
  Requests: "/mobile/requests",
  Profile: "/mobile/profile",
};

export const hasTab = (role: FieldRole, tab: FieldTab) => {
  const { left, right } = tabsForRole(role);
  return tab === "Scan" || left.includes(tab) || right.includes(tab);
};

/** The tab an address belongs to (sub-screens included), or null. */
export function tabForPath(pathname: string): FieldTab | null {
  const hit = (Object.entries(TAB_HREF) as [FieldTab, string][]).find(([, href]) => pathname === href || pathname.startsWith(`${href}/`));
  return hit ? hit[0] : null;
}

/** Where a notification leads in the field app: the record's own screen
 *  when there is one, else the tab its kind belongs to. */
export function fieldNotificationHref(
  n: { type: string; refTable: string | null; refId: string | null },
  role: FieldRole,
): string {
  if (n.refId && n.refTable === "work_orders") return `/mobile/jobs/${n.refId}`;
  if (n.refId && n.refTable === "inspections") return `/mobile/inspections/${n.refId}`;
  if (n.refId && n.refTable === "service_requests") return `/mobile/requests/${n.refId}`;
  // Requisitions are raised and approved on the phone (owner, 19-11-2026).
  if (n.refId && n.refTable === "requisitions") return `/mobile/purchases/${n.refId}`;
  // A payment is approved on the phone too (owner, 01-12-2026).
  if (n.refId && n.refTable === "payment_requests") return `/mobile/purchases/payments/${n.refId}`;
  // A purchase order's notice opens the request it is for.
  if (n.refId && n.refTable === "purchase_orders") return `/mobile/purchases/po/${n.refId}`;
  const tab: FieldTab =
    n.type === "due_today"
      ? role === "Technician"
        ? "Tasks"
        : "Inspections"
      : n.type === "inspection_assigned"
        ? "Inspections"
        : n.type === "auto_checkout"
          ? "Scan"
          : role === "Housekeeping"
            ? "Cleaning"
            : "Tasks";
  return TAB_HREF[hasTab(role, tab) ? tab : homeTab(role)];
}

/** "Just now", "5 min ago", "2 h ago", "Yesterday", then DD-MM-YYYY: how
 *  long ago, for field lists. Days follow the client's time zone (IST). */
export function timeAgo(value: string | null | undefined, timeZone: string, now: Date = new Date()): string {
  if (!value) return "";
  const then = new Date(value);
  if (Number.isNaN(then.getTime())) return "";
  const mins = Math.round((now.getTime() - then.getTime()) / 60_000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins} min ago`;
  const today = todayIso(timeZone, now);
  const day = todayIso(timeZone, then);
  if (day === today) return `${Math.round(mins / 60)} h ago`;
  if (day === previousIsoDate(today)) return "Yesterday";
  return formatDate(day);
}
