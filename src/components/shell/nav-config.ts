import {
  Box,
  Building2,
  CalendarDays,
  ChartColumn,
  ClipboardCheck,
  FileText,

  Inbox,
  LayoutDashboard,
  ListChecks,
  type LucideIcon,
  MapPin,
  Package,
  QrCode,
  ScrollText,
  ShieldCheck,
  ShoppingCart,
  Stamp,
  Tag,
  Truck,
  Users,
  Wallet,
  Wrench,
} from "lucide-react";
import { moduleEnabled, type AppModule, type ModuleRequirement } from "@/lib/modules";
import type { DeskAccess } from "@/lib/procurement";

// Task-based navigation from the canvas read-me ("from 23 links to a
// task-based structure"). Preventive, Corrective and Housekeeping are views of
// one Work orders table. Badges come from live data in their phase; none are
// faked here. The canvas's "vendors to review" badge is NOT approved
// (docs/context/05-design.md), so it is left out.

export type NavLeaf = {
  label: string;
  href: string;
  /** Build phase that delivers the page (docs/context/00-README.md). */
  phase: 1 | 2 | 3 | 4 | 5;
  /** Module(s) the client needs switched on; none = core, always shown. */
  module?: ModuleRequirement;
  /** A second module needed as well (module lists are "any of"). */
  alsoNeeds?: AppModule;
  /** The page has its own route, so the "arrives in phase N" placeholder
   *  doesn't generate it. */
  built?: true;
  /** Who sees it: Admins (default), the procurement roles (owner,
   *  19-11-2026), both (owner, 21-11-2026), every staff member (owner,
   *  02-12-2026; "staff_not_admin" leaves Admins out), or the head of a
   *  department. */
  audience?: "procurement" | "procurement_and_admin" | "reports" | "staff" | "staff_not_admin" | "hod" | "inventory";
};

export type NavItem = NavLeaf & {
  icon: LucideIcon;
  children?: NavLeaf[];
};

export type NavGroup = { label: string; items: NavItem[] };

export const ADMIN_HOME = "/admin";

export const NAV: NavGroup[] = [
  {
    label: "Overview",
    items: [
      { label: "Dashboard", href: ADMIN_HOME, icon: LayoutDashboard, phase: 3, built: true },
      { label: "Reports", href: "/admin/reports", icon: ChartColumn, phase: 3, audience: "reports", built: true },
    ],
  },
  {
    label: "Operations",
    items: [
      // Requests feed maintenance and housekeeping jobs.
      { label: "Service requests", href: "/admin/service-requests", icon: Inbox, phase: 3, module: ["maintenance", "housekeeping"], built: true },
      {
        label: "Work orders",
        href: "/admin/work-orders",
        icon: Wrench,
        phase: 3,
        module: ["maintenance", "housekeeping"],
        built: true,
        children: [
          { label: "Preventive", href: "/admin/work-orders/preventive", phase: 3, module: "maintenance", built: true },
          { label: "Corrective", href: "/admin/work-orders/corrective", phase: 3, module: "maintenance", built: true },
          { label: "Housekeeping", href: "/admin/work-orders/housekeeping", phase: 3, module: "housekeeping", built: true },
        ],
      },
      { label: "Inspections", href: "/admin/inspections", icon: ClipboardCheck, phase: 3, module: "inspections", built: true },
      { label: "Outside repairs", href: "/admin/outside-repairs", icon: Truck, phase: 3, module: "outside_repairs", built: true },
      { label: "Reservations", href: "/admin/reservations", icon: CalendarDays, phase: 3, module: "reservations", built: true },
    ],
  },
  {
    label: "Procurement",
    items: [
      // Everyone in the procurement flow on the desk starts here (owner, 27-11-2026).
      // The redesign (owner, 10-12-2026): Home (your tasks) and Purchases (one
      // list with views, each row opening its purchase file).
      { label: "Home", href: "/admin/procurement", icon: LayoutDashboard, phase: 5, module: "procurement", audience: "staff", built: true },
      { label: "Purchases", href: "/admin/procurement/requisitions", icon: ShoppingCart, phase: 5, module: "procurement", audience: "staff", built: true },
      // What every staff member works from (owner, 02-12-2026).
      { label: "My department", href: "/admin/procurement/my-department", icon: Users, phase: 5, module: "procurement", audience: "hod", built: true },
      { label: "Purchase orders", href: "/admin/procurement/purchase-orders", icon: FileText, phase: 5, module: "procurement", audience: "procurement", built: true },
      { label: "Payments", href: "/admin/procurement/payments", icon: Wallet, phase: 5, module: "procurement", audience: "procurement_and_admin", built: true },
      { label: "Assets to register", href: "/admin/procurement/assets-to-register", icon: Box, phase: 5, module: "procurement", audience: "staff", built: true },
      { label: "PO terms", href: "/admin/procurement/po-terms", icon: ScrollText, phase: 5, module: "procurement", audience: "procurement_and_admin", built: true },
    ],
  },
  {
    label: "Help",
    items: [
      // Report a problem and follow it (owner, 02-12-2026). Admins have the full list under Operations.
      { label: "Service requests", href: "/admin/my-requests", icon: Inbox, phase: 5, module: ["maintenance", "housekeeping"], alsoNeeds: "procurement", audience: "staff_not_admin", built: true },
    ],
  },
  {
    label: "Assets",
    items: [
      // Read only for the inventory keepers (owner, 10-12-2026).
      { label: "Assets", href: "/admin/assets", icon: Box, phase: 2, audience: "inventory", built: true },
      // Warranty and AMC contracts are core (owner, 18-11-2026); the
      // warranty_amc module adds reminders on top.
      { label: "Warranty & AMC", href: "/admin/contracts", icon: ShieldCheck, phase: 2, built: true },
      { label: "Spares & inventory", href: "/admin/spares", icon: Package, phase: 2, module: "spares", audience: "inventory", built: true },
      { label: "QR codes", href: "/admin/qr-codes", icon: QrCode, phase: 2, built: true },
      { label: "Documents", href: "/admin/documents", icon: FileText, phase: 2, built: true },
    ],
  },
  {
    label: "Setup",
    items: [
      { label: "Locations", href: "/admin/locations", icon: MapPin, phase: 2, built: true },
      { label: "Categories", href: "/admin/categories", icon: Tag, phase: 2, built: true },
      // Templates serve preventive jobs and inspections.
      { label: "Checklist templates", href: "/admin/templates", icon: ListChecks, phase: 2, module: ["maintenance", "inspections"], built: true },
      { label: "Vendors", href: "/admin/vendors", icon: Building2, phase: 2, built: true },
      { label: "People & departments", href: "/admin/people", icon: Users, phase: 2, built: true },
      { label: "Who approves what", href: "/admin/procurement/approval-steps", icon: Stamp, phase: 5, module: "procurement", built: true },
    ],
  },
];

/** Everything on the desk (an Admin who also has a procurement role). */
export const FULL_DESK: DeskAccess = { admin: true, procurement: true, reports: true, inventory: true, staff: true, hod: true };

function seen(leaf: NavLeaf, access: DeskAccess): boolean {
  switch (leaf.audience) {
    case "reports":
      return access.reports || access.inventory || Boolean(access.hod);
    case "procurement":
      return access.procurement;
    case "procurement_and_admin":
      return access.procurement || access.admin;
    case "staff":
      return access.staff || access.procurement || access.admin;
    case "staff_not_admin":
      return access.staff || access.procurement;
    case "hod":
      return Boolean(access.hod);
    case "inventory":
      return access.inventory || Boolean(access.hod);
    default:
      return access.admin;
  }
}

/** The navigation for a client and a person: entries whose module is off,
 *  or that aren't for this person, are left out; a parent keeps only the
 *  views the client has. Groups left empty disappear. */
export function navForModules(enabled: readonly AppModule[], nav: NavGroup[] = NAV, access: DeskAccess = FULL_DESK): NavGroup[] {
  return nav
    .map((group) => ({
      ...group,
      items: group.items
        .filter((item) => moduleEnabled(item.module, enabled) && (!item.alsoNeeds || enabled.includes(item.alsoNeeds)) && seen(item, access))
        .map((item) =>
          item.children
            ? { ...item, children: item.children.filter((c) => moduleEnabled(c.module, enabled)) }
            : item,
        ),
    }))
    .filter((group) => group.items.length > 0);
}

function normalise(pathname: string): string {
  const p = pathname.split(/[?#]/)[0] ?? "/";
  return p.length > 1 && p.endsWith("/") ? p.slice(0, -1) : p;
}

/** True when `href` is the current page or a page under it. The dashboard
 *  (/admin) matches only itself, or every admin page would light it up. */
/** Overview pages that sit above their siblings in the address: lit only on themselves. */
const EXACT_ONLY = new Set([ADMIN_HOME, "/admin/procurement"]);

/** The pages beside the purchase files under /admin/procurement. */
const PROCUREMENT_PAGES = new Set(["requisitions", "waiting", "my-department", "purchase-orders", "payments", "assets-to-register", "po-terms", "approval-steps", "order"]);

/** A purchase file (/admin/procurement/REQ-…), its job pages, or a new request. */
export function isPurchaseFile(path: string): boolean {
  const m = /^\/admin\/procurement\/([^/]+)/.exec(path);
  return m !== null && !PROCUREMENT_PAGES.has(m[1]);
}

export function isActive(href: string, pathname: string): boolean {
  const path = normalise(pathname);
  if (href === "/admin/procurement/requisitions" && isPurchaseFile(path)) return true;
  if (EXACT_ONLY.has(href)) return path === href;
  return path === href || path.startsWith(`${href}/`);
}

export type Crumb = { label: string; href?: string };

/** Breadcrumbs for the header: Group › Item (› View). The last one is the
 *  current page and has no link. */
export function breadcrumbsFor(pathname: string): Crumb[] {
  const path = normalise(pathname);
  for (const group of NAV) {
    for (const item of group.items) {
      for (const child of item.children ?? []) {
        if (isActive(child.href, path)) {
          return [
            { label: group.label },
            { label: item.label, href: item.href },
            { label: child.label },
          ];
        }
      }
      if (isActive(item.href, path)) {
        return [{ label: group.label }, { label: item.label }];
      }
    }
  }
  return [];
}

/** The nav entry for an exact admin path (for "comes in a later phase" pages). */
export function findNavLeaf(pathname: string): NavLeaf | null {
  const path = normalise(pathname);
  for (const group of NAV) {
    for (const item of group.items) {
      if (item.href === path) return item;
      for (const child of item.children ?? []) {
        if (child.href === path) return child;
      }
    }
  }
  return null;
}

/** Every admin path in the nav for the placeholder page: not the dashboard,
 *  not pages that have their own route. As path segments. */
export function navSectionParams(): { section: string[] }[] {
  const out: { section: string[] }[] = [];
  for (const group of NAV) {
    for (const item of group.items) {
      for (const leaf of [item, ...(item.children ?? [])]) {
        if (leaf.href === ADMIN_HOME || leaf.built) continue;
        out.push({ section: leaf.href.replace(`${ADMIN_HOME}/`, "").split("/") });
      }
    }
  }
  return out;
}

export type Destination = {
  label: string;
  href: string;
  icon: LucideIcon;
  /** Where it sits, for the search list: "Operations" or "Operations › Work orders". */
  trail: string;
};

/** Every page this client has, flat, for the search (Ctrl K) list. Views
 *  (Preventive…) carry their parent's icon. */
export function destinationsFor(enabled: readonly AppModule[], access: DeskAccess = FULL_DESK): Destination[] {
  const out: Destination[] = [];
  for (const group of navForModules(enabled, NAV, access)) {
    for (const item of group.items) {
      out.push({ label: item.label, href: item.href, icon: item.icon, trail: group.label });
      for (const child of item.children ?? []) {
        out.push({
          label: child.label,
          href: child.href,
          icon: item.icon,
          trail: `${group.label} › ${item.label}`,
        });
      }
    }
  }
  return out;
}
