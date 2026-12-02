// Desktop and Mobile (owner, 02-12-2026): procurement is done on the desktop
// pages (/admin), field work in the field app (/mobile). Pure, so the pages,
// the alerts and the tests agree. These are screen rules, not access rules:
// pages, Server Actions and RLS decide what a person may do.

/** A phone or tablet, or a laptop or desktop computer. */
export type Device = "touch" | "pointer";
export type Workspace = "desktop" | "mobile";

/** What the browser told us about the device (set by deviceBootScript). */
export const DEVICE_COOKIE = "anx_device";

/** What this person chose on this device. */
export const workspaceCookie = (userId: string) => `anx_ws_${userId.replace(/[^0-9a-f]/gi, "").slice(0, 16)}`;

/**
 * Runs in <head> on every page: is the main pointer a finger? A tablet is, at
 * any width (an iPad says it is a Mac, so its name alone isn't enough); a
 * laptop with a touch screen isn't.
 */
export const deviceBootScript = `(function(){try{document.cookie="${DEVICE_COOKIE}="+(window.matchMedia("(pointer: coarse)").matches?"touch":"pointer")+";path=/;max-age=31536000;samesite=lax"+(location.protocol==="https:"?";secure":"");}catch(e){}})();`;

/** The device: what the browser said, or (on a first visit) its name. */
export function deviceOf(cookie: string | undefined, userAgent: string | null): Device {
  if (cookie === "touch" || cookie === "pointer") return cookie;
  return /Android|iPhone|iPad|iPod|Mobi|Tablet|Silk/i.test(userAgent ?? "") ? "touch" : "pointer";
}

/** The workspace someone starts in. `desk`: staff with the desktop pages.
 *  Field work isn't done on a computer, so only a phone or tablet has a choice. */
export function startsIn(who: { admin: boolean; desk: boolean }, device: Device, choice: string | undefined): Workspace {
  if (who.admin) return "desktop";
  if (!who.desk) return "mobile";
  if (device === "pointer") return "desktop";
  return choice === "desktop" ? "desktop" : "mobile";
}

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";

/** A field-app address we may show as a QR code or go to. */
export const isMobilePath = (path: unknown): path is string => typeof path === "string" && /^\/mobile(\/[A-Za-z0-9_-]+)*$/.test(path) && path.length <= 200;

/** "Open this on your phone", for a field-app address. */
export const onPhoneHref = (path: string) => `/admin/on-phone?to=${encodeURIComponent(isMobilePath(path) ? path : "/mobile")}`;

/** Where a field-app address leads on a computer: the desktop page for the
 *  same thing, or "open it on your phone". */
export function desktopHref(pathname: string, who: { procurement: boolean }): string {
  const id = (base: string) => new RegExp(`^${base}/(${UUID})$`, "i").exec(pathname)?.[1] ?? null;
  const payment = id("/mobile/purchases/payments");
  if (payment) return who.procurement ? `/admin/procurement/payments?open=${payment}` : onPhoneHref(pathname);
  const po = id("/mobile/purchases/po");
  if (po) return `/admin/procurement/order/${po}`;
  const purchase = id("/mobile/purchases");
  if (purchase) return `/admin/procurement/requisitions?view=all&open=${purchase}`;
  if (pathname === "/mobile/purchases/new") return "/admin/procurement/requisitions?create=1";
  if (pathname.startsWith("/mobile/purchases")) return "/admin/procurement";
  const request = id("/mobile/requests");
  if (request) return `/admin/my-requests?open=${request}`;
  if (pathname === "/mobile/requests/new") return "/admin/my-requests?create=1";
  if (pathname === "/mobile/requests") return "/admin/my-requests";
  if (["/mobile", "/mobile/home", "/mobile/profile", "/mobile/notifications"].includes(pathname)) return "/admin";
  return onPhoneHref(pathname);
}

/** Where an alert leads on the desktop for staff who aren't Admins. Null when
 *  it points nowhere they can open. */
export function staffAlertHref(refTable: string | null, refId: string | null, who: { procurement: boolean }): string | null {
  const id = refId && new RegExp(`^${UUID}$`, "i").test(refId) ? refId : null;
  switch (refTable) {
    case "requisitions":
      return id ? `/admin/procurement/requisitions?view=all&open=${id}` : "/admin/procurement/requisitions";
    case "purchase_orders":
      if (who.procurement) return id ? `/admin/procurement/purchase-orders?open=${id}` : "/admin/procurement/purchase-orders";
      return id ? `/admin/procurement/order/${id}` : "/admin/procurement/requisitions";
    case "payment_requests":
      if (who.procurement) return id ? `/admin/procurement/payments?open=${id}` : "/admin/procurement/payments";
      return id ? onPhoneHref(`/mobile/purchases/payments/${id}`) : null;
    case "service_requests":
      return id ? `/admin/my-requests?open=${id}` : "/admin/my-requests";
    case "work_orders":
      return onPhoneHref(id ? `/mobile/jobs/${id}` : "/mobile");
    case "inspections":
      return onPhoneHref(id ? `/mobile/inspections/${id}` : "/mobile/inspections");
    default:
      return null;
  }
}
