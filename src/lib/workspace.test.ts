import { describe, expect, it } from "vitest";
import { desktopHref, deviceOf, isMobilePath, onPhoneHref, staffAlertHref, startsIn, workspaceCookie } from "./workspace";

const id = "0f8fad5b-d9cb-469f-a165-70867728950e";
const faculty = { admin: false, desk: true };

describe("the device", () => {
  it("believes the browser, and falls back to its name on a first visit", () => {
    expect(deviceOf("touch", "Mozilla/5.0 (Windows NT 10.0)")).toBe("touch");
    expect(deviceOf("pointer", "iPhone")).toBe("pointer");
    expect(deviceOf(undefined, "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0)")).toBe("touch");
    expect(deviceOf(undefined, "Mozilla/5.0 (Linux; Android 15; SM-X200)")).toBe("touch");
    expect(deviceOf(undefined, "Mozilla/5.0 (Windows NT 10.0; Win64)")).toBe("pointer");
    expect(deviceOf("nonsense", null)).toBe("pointer");
  });
});

describe("where someone starts", () => {
  it("a computer opens Desktop, whatever was chosen; a phone or tablet Mobile, unless they chose Desktop", () => {
    expect(startsIn(faculty, "pointer", undefined)).toBe("desktop");
    expect(startsIn(faculty, "pointer", "mobile")).toBe("desktop");
    expect(startsIn(faculty, "touch", undefined)).toBe("mobile");
    expect(startsIn(faculty, "touch", "mobile")).toBe("mobile");
    expect(startsIn(faculty, "touch", "desktop")).toBe("desktop");
  });
  it("Admins have no Mobile; guests and clients without procurement have no Desktop", () => {
    expect(startsIn({ admin: true, desk: false }, "touch", "mobile")).toBe("desktop");
    expect(startsIn({ admin: false, desk: false }, "pointer", "desktop")).toBe("mobile");
  });
  it("each person has their own choice on a shared device", () => {
    expect(workspaceCookie(id)).toBe("anx_ws_0f8fad5bd9cb469f");
    expect(workspaceCookie("11111111-d9cb-469f-a165-70867728950e")).not.toBe(workspaceCookie(id));
  });
});

describe("a field-app address on a computer", () => {
  const to = (p: string, procurement = false) => desktopHref(p, { procurement });
  it("procurement and service requests open their desktop page", () => {
    expect(to("/mobile/purchases")).toBe("/admin/procurement");
    expect(to("/mobile/purchases/new")).toBe("/admin/procurement/requisitions?create=1");
    expect(to(`/mobile/purchases/${id}`)).toBe(`/admin/procurement/requisitions?view=all&open=${id}`);
    expect(to(`/mobile/purchases/po/${id}`)).toBe(`/admin/procurement/order/${id}`);
    expect(to(`/mobile/purchases/payments/${id}`, true)).toBe(`/admin/procurement/payments?open=${id}`);
    expect(to("/mobile/requests")).toBe("/admin/my-requests");
    expect(to(`/mobile/requests/${id}`)).toBe(`/admin/my-requests?open=${id}`);
    expect(to("/mobile")).toBe("/admin");
  });
  it("scanning, check-in, jobs, cleaning and inspections are for the phone", () => {
    for (const p of ["/mobile/scan", "/mobile/pick", `/mobile/rooms/${id}`, `/mobile/jobs/${id}`, "/mobile/tasks", "/mobile/cleaning", `/mobile/inspections/${id}`]) {
      expect(to(p)).toBe(onPhoneHref(p));
    }
    // A payment approver without a procurement role has no payments page.
    expect(to(`/mobile/purchases/payments/${id}`)).toBe(onPhoneHref(`/mobile/purchases/payments/${id}`));
  });
});

describe("field-app addresses we accept", () => {
  it("only paths under /mobile, nothing that leaves the site", () => {
    expect(isMobilePath(`/mobile/jobs/${id}`)).toBe(true);
    for (const bad of ["/mobilex", "//evil.example/mobile", "/mobile/../admin", "/mobile?x=1", "/mobile//x", "https://evil.example", "", null, ["/mobile"]]) expect(isMobilePath(bad)).toBe(false);
    expect(onPhoneHref("//evil.example")).toBe("/admin/on-phone?to=%2Fmobile");
  });
});

describe("an alert on the desktop, for staff", () => {
  it("opens what they can open, and nothing else", () => {
    const staff = { procurement: false };
    expect(staffAlertHref("requisitions", id, staff)).toBe(`/admin/procurement/requisitions?view=all&open=${id}`);
    expect(staffAlertHref("purchase_orders", id, staff)).toBe(`/admin/procurement/order/${id}`);
    expect(staffAlertHref("purchase_orders", id, { procurement: true })).toBe(`/admin/procurement/purchase-orders?open=${id}`);
    expect(staffAlertHref("payment_requests", id, { procurement: true })).toBe(`/admin/procurement/payments?open=${id}`);
    expect(staffAlertHref("payment_requests", id, staff)).toBe(onPhoneHref(`/mobile/purchases/payments/${id}`));
    expect(staffAlertHref("service_requests", id, staff)).toBe(`/admin/my-requests?open=${id}`);
    expect(staffAlertHref("work_orders", id, staff)).toBe(onPhoneHref(`/mobile/jobs/${id}`));
    for (const adminOnly of ["assets", "contracts", "approval_steps", "outside_repairs", "goods_receipt_items", null]) expect(staffAlertHref(adminOnly, id, { procurement: true })).toBeNull();
    expect(staffAlertHref("requisitions", "x&view=mine", staff)).toBe("/admin/procurement/requisitions");
  });
});
