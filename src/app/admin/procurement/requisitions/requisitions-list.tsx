import "server-only";

import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import type { requireProcurementStaff } from "@/lib/auth";
import { isId } from "@/lib/form-actions";
import { renderStamp } from "@/lib/render-stamp";
import { RequisitionsBrowser, type RequisitionsMode } from "./requisitions-browser";

type Member = Awaited<ReturnType<typeof requireProcurementStaff>>;
type Query = Record<string, string | string[] | undefined>;

/** The list of requisitions for three pages: Requisitions (with its tabs),
 *  Waiting for me, and My department. The rows are kept in the browser
 *  (TanStack Query, /api/q/requisitions); this wrapper sends old links on
 *  and passes who is asking. */
export function RequisitionsList({
  member,
  query,
  title,
  mode,
  above,
  back,
}: {
  member: Member;
  query: Query;
  title: string;
  mode: RequisitionsMode;
  above?: ReactNode;
  /** A link back, above the title, for a list opened from another page. */
  back?: { href: string; label: string };
}) {
  const { ctx, access } = member;
  const wanted = typeof query.open === "string" && isId(query.open) ? query.open : null;
  // Each purchase has its own page now (owner, 10-12-2026): older links with ?open= go there.
  if (wanted) redirect(`/admin/procurement/${wanted}`);
  if (query.create === "1") redirect("/admin/procurement/new");
  return (
    <RequisitionsBrowser
      orgId={ctx.brand.id}
      me={ctx.user.id}
      title={title}
      mode={mode}
      // Other staff start on their own; the procurement roles on what waits for them.
      defaultView={access.procurement || access.admin ? "waiting" : "mine"}
      timeZone={ctx.timeZone}
      above={above}
      back={back}
      renderedAt={renderStamp()}
    />
  );
}
