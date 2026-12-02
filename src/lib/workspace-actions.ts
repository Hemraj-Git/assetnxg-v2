"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { requireMember } from "@/lib/auth";
import { onPhoneHref, workspaceCookie } from "@/lib/workspace";
import { getDevice, hasBothWorkspaces } from "@/lib/workspace-server";

/** "Switch to Mobile" and "Switch to Desktop" (owner, 02-12-2026). The choice
 *  is kept on this device for this person. On a computer Mobile opens on the
 *  phone instead, so nothing is kept there. */
export async function switchWorkspace(to: "desktop" | "mobile"): Promise<void> {
  const { ctx } = await requireMember();
  if (!hasBothWorkspaces(ctx) || (to !== "desktop" && to !== "mobile")) redirect("/admin");
  const device = await getDevice();
  if (device === "pointer") redirect(to === "mobile" ? onPhoneHref("/mobile") : "/admin");
  const jar = await cookies();
  jar.set(workspaceCookie(ctx.user.id), to, { path: "/", maxAge: 365 * 24 * 3600, sameSite: "lax", httpOnly: true, secure: process.env.NODE_ENV === "production" });
  redirect(to === "desktop" ? "/admin" : "/mobile");
}
