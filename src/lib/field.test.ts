import { describe, expect, it } from "vitest";
import { fieldNotificationHref, fieldRole, hasTab, homeTab, tabForPath, tabsForRole, timeAgo } from "./field";

describe("fieldRole", () => {
  it("sends Admins to the desk and picks the field role by precedence", () => {
    expect(fieldRole(["admin", "technician"])).toBeNull();
    expect(fieldRole(["housekeeping", "technician"])).toBe("Technician");
    expect(fieldRole(["housekeeping"])).toBe("Housekeeping");
    expect(fieldRole(["faculty"])).toBe("Faculty");
    expect(fieldRole(["procurement_manager"])).toBe("Faculty");
    expect(fieldRole(["guest"])).toBe("Guest");
  });
});

describe("tabs", () => {
  it("keeps five items at most with Scan in the centre", () => {
    for (const role of ["Technician", "Housekeeping", "Faculty", "Guest"] as const) {
      const { left, right } = tabsForRole(role);
      expect(left.length + right.length + 1).toBeLessThanOrEqual(5);
      expect(hasTab(role, "Scan")).toBe(true);
    }
    expect(homeTab("Guest")).toBe("Scan");
    expect(homeTab("Housekeeping")).toBe("Cleaning");
    // Faculty and the procurement roles start on Home (owner, 02-12-2026).
    expect(homeTab("Faculty")).toBe("Home");
    expect(hasTab("Faculty", "Inspections")).toBe(true);
    expect(hasTab("Technician", "Home")).toBe(false);
    expect(hasTab("Guest", "Tasks")).toBe(false);
  });
  it("finds the tab of an address, sub-screens included", () => {
    expect(tabForPath("/mobile/tasks")).toBe("Tasks");
    expect(tabForPath("/mobile/inspections/abc")).toBe("Inspections");
    expect(tabForPath("/mobile/tasksx")).toBeNull();
    expect(tabForPath("/mobile")).toBeNull();
  });
});

describe("fieldNotificationHref", () => {
  const id = "0f8fad5b-d9cb-469f-a165-70867728950e";
  it("opens the record, or the tab its kind belongs to", () => {
    expect(fieldNotificationHref({ type: "wo_assigned", refTable: "work_orders", refId: id }, "Technician")).toBe(`/mobile/jobs/${id}`);
    expect(fieldNotificationHref({ type: "request_resolved", refTable: "service_requests", refId: id }, "Guest")).toBe(`/mobile/requests/${id}`);
    expect(fieldNotificationHref({ type: "due_today", refTable: "work_orders", refId: null }, "Technician")).toBe("/mobile/tasks");
    expect(fieldNotificationHref({ type: "due_today", refTable: null, refId: null }, "Faculty")).toBe("/mobile/inspections");
    expect(fieldNotificationHref({ type: "auto_checkout", refTable: "room_access_logs", refId: id }, "Guest")).toBe("/mobile/scan");
    expect(fieldNotificationHref({ type: "approval_requested", refTable: "payment_requests", refId: id }, "Faculty")).toBe(`/mobile/purchases/payments/${id}`);
    expect(fieldNotificationHref({ type: "procurement_update", refTable: "purchase_orders", refId: id }, "Faculty")).toBe(`/mobile/purchases/po/${id}`);
    expect(fieldNotificationHref({ type: "approval_requested", refTable: "requisitions", refId: id }, "Faculty")).toBe(`/mobile/purchases/${id}`);
    // A tab the role doesn't have falls back to its home tab.
    expect(fieldNotificationHref({ type: "wo_assigned", refTable: null, refId: null }, "Faculty")).toBe("/mobile/home");
  });
});

describe("timeAgo", () => {
  const tz = "Asia/Kolkata";
  const now = new Date("2026-11-19T09:30:00Z"); // 15:00 IST
  it("says how long ago in plain words, days in IST", () => {
    expect(timeAgo("2026-11-19T09:29:40Z", tz, now)).toBe("Just now");
    expect(timeAgo("2026-11-19T09:25:00Z", tz, now)).toBe("5 min ago");
    expect(timeAgo("2026-11-19T07:30:00Z", tz, now)).toBe("2 h ago");
    expect(timeAgo("2026-11-18T18:40:00Z", tz, now)).toBe("15 h ago"); // 00:10 IST today
    expect(timeAgo("2026-11-18T18:20:00Z", tz, now)).toBe("Yesterday"); // 23:50 IST yesterday
    expect(timeAgo("2026-11-16T05:00:00Z", tz, now)).toBe("16-11-2026");
    expect(timeAgo(null, tz, now)).toBe("");
  });
});
