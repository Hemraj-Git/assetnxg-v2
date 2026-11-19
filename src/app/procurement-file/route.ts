import type { NextRequest } from "next/server";
import { getOrgContext } from "@/lib/auth";
import { deskAccess } from "@/lib/procurement";
import { isProcurementFilePath } from "@/lib/procurement-files";
import { createClient } from "@/lib/supabase/server";

// One procurement file through a short signed link. The procurement roles
// on the desk only, this client's folder only; storage's rules check again.
export async function GET(request: NextRequest) {
  const org = await getOrgContext();
  if (org.status === "signed-out") return Response.redirect(new URL("/sign-in", request.url), 307);
  if (org.status !== "ok" || !deskAccess(org.roles, org.modules).procurement) return new Response("Not found", { status: 404 });
  const path = request.nextUrl.searchParams.get("path");
  if (!isProcurementFilePath(path, org.brand.id)) return new Response("Not found", { status: 404 });
  const supabase = await createClient({ orgId: org.brand.id });
  const { data, error } = await supabase.storage.from("procurement").createSignedUrl(path, 120);
  if (error || !data) return new Response("Not found", { status: 404 });
  return Response.redirect(data.signedUrl, 302);
}
