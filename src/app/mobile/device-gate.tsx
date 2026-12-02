import { Suspense, type ReactNode } from "react";
import { getOrgContext } from "@/lib/auth";
import { deskAccess } from "@/lib/procurement";
import { getDevice, hasBothWorkspaces } from "@/lib/workspace-server";
import { FieldSkeleton } from "./field-skeleton";
import { ToDesktop } from "./to-desktop";

/** Staff who have both workspaces, on a computer: procurement and service
 *  requests open their desktop page, and field work says to open it on the
 *  phone (owner, 02-12-2026). Guests, and staff of a client without
 *  procurement, use the field app on a computer as before. */
export async function onComputerWithDesktop(): Promise<boolean> {
  const ctx = await getOrgContext();
  return ctx.status === "ok" && hasBothWorkspaces(ctx) && (await getDevice()) === "pointer";
}

export async function DeviceGate({ children }: { children: ReactNode }) {
  if (!(await onComputerWithDesktop())) return <>{children}</>;
  const ctx = await getOrgContext();
  if (ctx.status !== "ok") return null;
  return (
    <Suspense fallback={<FieldSkeleton />}>
      <ToDesktop procurement={deskAccess(ctx.roles, ctx.modules).procurement} />
    </Suspense>
  );
}
