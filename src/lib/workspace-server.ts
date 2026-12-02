import "server-only";

import { cookies, headers } from "next/headers";
import { cache } from "react";
import { canUseDesk, deskAccess } from "@/lib/procurement";
import { DEVICE_COOKIE, deviceOf, startsIn, workspaceCookie, type Device, type Workspace } from "@/lib/workspace";
import type { OrgContext } from "@/lib/auth";

// Reads cookies() and headers(): inside <Suspense> only (Cache Components).

/** The device this request comes from. */
export const getDevice = cache(async (): Promise<Device> => {
  const [jar, head] = await Promise.all([cookies(), headers()]);
  return deviceOf(jar.get(DEVICE_COOKIE)?.value, head.get("user-agent"));
});

type Ok = Extract<OrgContext, { status: "ok" }>;

/** Staff (not Admins) who have the desktop pages as well as the field app. */
export function hasBothWorkspaces(ctx: Ok): boolean {
  return !ctx.roles.includes("admin") && canUseDesk(deskAccess(ctx.roles, ctx.modules));
}

/** The workspace this person starts in, on this device. */
export async function startWorkspace(ctx: Ok): Promise<Workspace> {
  const [device, jar] = await Promise.all([getDevice(), cookies()]);
  return startsIn({ admin: ctx.roles.includes("admin"), desk: hasBothWorkspaces(ctx) }, device, jar.get(workspaceCookie(ctx.user.id))?.value);
}
