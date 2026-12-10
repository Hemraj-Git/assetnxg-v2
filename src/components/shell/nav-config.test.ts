import { describe, expect, it } from "vitest";
import { ALL_MODULES } from "@/lib/modules";
import type { DeskAccess } from "@/lib/procurement";
import { NAV, breadcrumbsFor, destinationsFor, findNavLeaf, isActive, navForModules, navSectionParams } from "./nav-config";

function labels(groups: ReturnType<typeof navForModules>): string[] {
  return groups.flatMap((g) => g.items.flatMap((i) => [i.label, ...(i.children ?? []).map((c) => c.label)]));
}

describe("navForModules", () => {
  it("shows everything when every module is on", () => {
    expect(labels(navForModules(ALL_MODULES))).toEqual(labels(NAV));
  });

  it("keeps core pages with no modules, and drops empty groups' module pages", () => {
    const l = labels(navForModules([]));
    expect(l).toEqual(expect.arrayContaining(["Dashboard", "Reports", "Assets", "QR codes", "Locations", "People & departments"]));
    expect(l).not.toEqual(expect.arrayContaining(["Work orders"]));
    expect(l).not.toContain("Service requests");
    expect(l).not.toContain("Spares & inventory");
    expect(l).not.toContain("Checklist templates");
  });

  it("shows only the work-order views the client has", () => {
    const l = labels(navForModules(["housekeeping"]));
    expect(l).toContain("Work orders");
    expect(l).toContain("Housekeeping");
    expect(l).not.toContain("Preventive");
    expect(l).not.toContain("Checklist templates");
  });

  it("shows checklist templates for inspections alone", () => {
    expect(labels(navForModules(["inspections"]))).toContain("Checklist templates");
  });

  it("removes a group that ends up empty", () => {
    const onlyOps = [{ label: "Ops", items: NAV[1].items }];
    expect(navForModules([], onlyOps)).toEqual([]);
  });
});

describe("isActive", () => {
  it("lights the dashboard only on /admin itself", () => {
    expect(isActive("/admin", "/admin")).toBe(true);
    expect(isActive("/admin", "/admin/")).toBe(true);
    expect(isActive("/admin", "/admin/assets")).toBe(false);
  });

  it("lights a section on its own page and pages under it", () => {
    expect(isActive("/admin/assets", "/admin/assets")).toBe(true);
    expect(isActive("/admin/assets", "/admin/assets/AST-0013")).toBe(true);
    expect(isActive("/admin/assets", "/admin/assets?status=open")).toBe(true);
  });

  it("lights the procurement overview only on itself, not on requisitions", () => {
    expect(isActive("/admin/procurement", "/admin/procurement")).toBe(true);
    expect(isActive("/admin/procurement", "/admin/procurement/requisitions")).toBe(false);
    expect(breadcrumbsFor("/admin/procurement/requisitions")).toEqual([{ label: "Procurement" }, { label: "Purchases" }]);
    // A purchase file sits under Purchases.
    expect(breadcrumbsFor("/admin/procurement/REQ-2026-0014")).toEqual([{ label: "Procurement" }, { label: "Purchases" }]);
    expect(breadcrumbsFor("/admin/procurement/REQ-2026-0014/receive")).toEqual([{ label: "Procurement" }, { label: "Purchases" }]);
    expect(breadcrumbsFor("/admin/procurement/payments")).toEqual([{ label: "Procurement" }, { label: "Payments" }]);
  });

  it("does not confuse sections that share a prefix", () => {
    expect(isActive("/admin/work-orders", "/admin/work-orders-archive")).toBe(false);
  });
});

describe("breadcrumbsFor", () => {
  it("gives Group › Item for a section", () => {
    expect(breadcrumbsFor("/admin/assets")).toEqual([
      { label: "Assets" },
      { label: "Assets" },
    ]);
  });

  it("gives Group › Work orders › View for a work-order view, linking the parent", () => {
    expect(breadcrumbsFor("/admin/work-orders/preventive")).toEqual([
      { label: "Operations" },
      { label: "Work orders", href: "/admin/work-orders" },
      { label: "Preventive" },
    ]);
  });

  it("is empty for unknown pages", () => {
    expect(breadcrumbsFor("/admin/nope")).toEqual([]);
  });
});

describe("findNavLeaf and navSectionParams", () => {
  it("finds exact entries only", () => {
    expect(findNavLeaf("/admin/vendors")?.label).toBe("Vendors");
    expect(findNavLeaf("/admin/vendors/VND-0001")).toBeNull();
  });

  it("lists every nav page except the dashboard, with unique paths", () => {
    const params = navSectionParams();
    const paths = params.map((p) => p.section.join("/"));
    // Every page of phases 1–3 has its own route; the placeholder route is gone.
    expect(paths).toEqual([]);
    expect(paths).not.toContain("reservations");
    expect(paths).not.toContain("outside-repairs");
    expect(paths).not.toContain("inspections");
    expect(paths).not.toContain("service-requests");
    expect(paths).not.toContain("");
    expect(paths).not.toContain("people"); // has its own route
    expect(paths).not.toContain("locations");
    expect(paths).not.toContain("categories");
    expect(paths).not.toContain("vendors");
    expect(paths).not.toContain("assets");
    expect(paths).not.toContain("contracts");
    expect(paths).not.toContain("templates");
    expect(paths).not.toContain("documents");
    expect(paths).not.toContain("spares");
    expect(paths).not.toContain("qr-codes");
    expect(paths).not.toContain("work-orders");
    expect(paths).not.toContain("work-orders/preventive");
    expect(new Set(paths).size).toBe(paths.length);
  });

  it("uses plain words for every label (no system words)", () => {
    const labels = NAV.flatMap((g) => g.items.flatMap((i) => [i.label, ...(i.children ?? []).map((c) => c.label)]));
    for (const label of labels) {
      expect(label).not.toMatch(/[_]|^[a-z]/);
    }
  });
});

describe("destinationsFor", () => {
  it("lists only the pages this client has, with where they sit", () => {
    const list = destinationsFor(["housekeeping"]);
    const byHref = Object.fromEntries(list.map((d) => [d.href, d.trail]));
    expect(byHref["/admin/work-orders/housekeeping"]).toBe("Operations › Work orders");
    expect(byHref["/admin/work-orders"]).toBe("Operations");
    expect(byHref["/admin/work-orders/preventive"]).toBeUndefined();
    expect(byHref["/admin/inspections"]).toBeUndefined();
    expect(byHref["/admin/assets"]).toBe("Assets");
  });

  it("with every module, has one entry per nav page", () => {
    const pages = NAV.flatMap((g) => g.items.flatMap((i) => [i, ...(i.children ?? [])]));
    expect(destinationsFor(ALL_MODULES)).toHaveLength(pages.length);
  });
});

describe("who sees the procurement pages", () => {
  const procurementPages = (access: DeskAccess) =>
    navForModules(["procurement"], NAV, access)
      .find((g) => g.label === "Procurement")
      ?.items.map((i) => i.label) ?? [];

  it("Admins see the overview and requisitions (owner, 21-11 and 27-11-2026)", () => {
    expect(procurementPages({ admin: true, procurement: false, reports: true, inventory: true, staff: false })).toEqual(["Home", "Purchases", "Payments", "Assets to register", "PO terms"]);
  });

  it("procurement roles see the whole flow, the assets and inventory (10-12-2026), and no other Admin pages", () => {
    const manager = { admin: false, procurement: true, reports: true, inventory: true, staff: true };
    expect(procurementPages(manager)).toEqual(["Home", "Purchases", "Purchase orders", "Payments", "Assets to register", "PO terms"]);
    const all = labels(navForModules(["procurement", "spares"], NAV, manager));
    expect(all).toContain("Assets");
    expect(all).toContain("Spares & inventory");
    expect(all).not.toContain("Warranty & AMC");
    expect(all).not.toContain("Categories");
  });

  it("Reports: Admins, the procurement report roles, and the inventory keepers (asset reports); not other staff", () => {
    const seen = (access: DeskAccess) => labels(navForModules(["procurement"], NAV, access)).includes("Reports");
    expect(seen({ admin: false, procurement: true, reports: true, inventory: true, staff: true })).toBe(true);
    expect(seen({ admin: false, procurement: true, reports: false, inventory: true, staff: true })).toBe(true);
    expect(seen({ admin: false, procurement: false, reports: false, inventory: false, staff: true })).toBe(false);
    expect(seen({ admin: true, procurement: false, reports: true, inventory: true, staff: false })).toBe(true);
  });

  it("other staff see only their own procurement pages and service requests (owner, 02-12-2026)", () => {
    const faculty: DeskAccess = { admin: false, procurement: false, reports: false, inventory: false, staff: true };
    expect(labels(navForModules(ALL_MODULES, NAV, faculty))).toEqual(["Home", "Purchases", "Assets to register", "Service requests"]);
    // A head of department is in the procurement flow: assets and inventory too.
    const hod = labels(navForModules(ALL_MODULES, NAV, { ...faculty, hod: true }));
    expect(hod).toContain("My department");
    expect(hod).toContain("Assets");
    expect(hod).toContain("Spares & inventory");
    // Without procurement there is no desk for them, so no service requests page either.
    expect(labels(navForModules(["maintenance"], NAV, { ...faculty, staff: false }))).toEqual([]);
  });

  it("an Admin keeps the full service requests page, not the staff one", () => {
    const admin: DeskAccess = { admin: true, procurement: false, reports: true, inventory: true, staff: false };
    const hrefs = navForModules(ALL_MODULES, NAV, admin).flatMap((g) => g.items.map((i) => i.href));
    expect(hrefs).toContain("/admin/service-requests");
    expect(hrefs).not.toContain("/admin/my-requests");
  });
});
