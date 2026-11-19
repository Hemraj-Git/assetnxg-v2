import {
  Box,
  CalendarClock,
  CalendarDays,
  ClipboardCheck,
  Inbox,
  Package,
  Truck,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import { moduleEnabled, type AppModule, type ModuleRequirement } from "@/lib/modules";

// Canvas · Header menus › Create. Short forms will open a dialog on the
// current page; the wizards (Asset, Spare) a full page. Each entry gets its
// `href` when its form is built (phases 2 and 3); until then it shows as
// "Soon" and does nothing.

export type CreateItem = {
  label: string;
  icon: LucideIcon;
  /** Module(s) the client needs; none = core. */
  module?: ModuleRequirement;
  /** Where it opens, once built. */
  href: string | null;
  /** Work comes first, registry second (separator between). */
  section: "work" | "registry";
};

export const CREATE_ITEMS: CreateItem[] = [
  { label: "Work order", icon: Wrench, module: ["maintenance", "housekeeping"], href: "/admin/work-orders?create=1", section: "work" },
  { label: "Service request", icon: Inbox, module: ["maintenance", "housekeeping"], href: "/admin/service-requests?create=1", section: "work" },
  { label: "PM schedule", icon: CalendarClock, module: "maintenance", href: "/admin/work-orders/preventive", section: "work" },
  { label: "Inspection", icon: ClipboardCheck, module: "inspections", href: "/admin/inspections?create=1", section: "work" },
  { label: "Reservation", icon: CalendarDays, module: "reservations", href: "/admin/reservations?create=1", section: "work" },
  { label: "Asset", icon: Box, href: "/admin/assets/new", section: "registry" },
  { label: "Spare", icon: Package, module: "spares", href: "/admin/spares/new", section: "registry" },
  { label: "Send for outside repair", icon: Truck, module: "outside_repairs", href: "/admin/outside-repairs?create=1", section: "registry" },
];

/** The Create entries this client has, in menu order. */
export function createItemsFor(
  modules: readonly AppModule[],
  items: readonly CreateItem[] = CREATE_ITEMS,
): CreateItem[] {
  return items.filter((item) => moduleEnabled(item.module, modules));
}
