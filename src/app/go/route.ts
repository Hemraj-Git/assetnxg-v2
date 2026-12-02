import { NextResponse, type NextRequest } from "next/server";
import { getOrgContext } from "@/lib/auth";
import { fieldNotificationHref, fieldRole } from "@/lib/field";
import { isId } from "@/lib/form-actions";
import { notificationHref } from "@/lib/notifications";
import { deskAccess } from "@/lib/procurement";
import { requestOrigin } from "@/lib/request-origin";
import { staffAlertHref } from "@/lib/workspace";
import { startWorkspace } from "@/lib/workspace-server";

// Where a pop-up alert opens: decided when it is tapped, for the person
// signed in and the device in their hand (owner, 02-12-2026). The alert only
// says what it is about: /go?type=…&table=…&id=…. The page it leads to checks
// access, as always.
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const word = (v: string | null) => (v && /^[a-z_]{1,40}$/.test(v) ? v : null);
  const type = word(params.get("type")) ?? "";
  const refTable = word(params.get("table"));
  const refId = isId(params.get("id")) ? params.get("id") : null;
  const origin = (await requestOrigin()).replace(/\/+$/, "");
  const to = (path: string) => NextResponse.redirect(`${origin}${path}`, { headers: { "Cache-Control": "no-store" } });

  const ctx = await getOrgContext();
  if (ctx.status === "signed-out") return to(`/sign-in?next=${encodeURIComponent(`/go${request.nextUrl.search}`)}`);
  if (ctx.status !== "ok") return to("/admin");
  if (ctx.roles.includes("admin")) return to(notificationHref(refTable, refId) ?? "/admin");
  const role = fieldRole(ctx.roles) ?? "Guest";
  if ((await startWorkspace(ctx)) === "mobile") return to(fieldNotificationHref({ type, refTable, refId }, role));
  return to(staffAlertHref(refTable, refId, deskAccess(ctx.roles, ctx.modules)) ?? "/admin");
}
