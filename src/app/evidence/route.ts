import type { NextRequest } from "next/server";
import { getOrgContext } from "@/lib/auth";
import { isEvidencePath } from "@/lib/evidence";
import { createClient } from "@/lib/supabase/server";

// One evidence photo, through a short signed link. Signed in only, this
// client's folder only; storage's own rules decide who may read it (staff,
// or the person who took it).
export async function GET(request: NextRequest) {
  const org = await getOrgContext();
  if (org.status !== "ok") return new Response("Not found", { status: 404 });
  const path = request.nextUrl.searchParams.get("path");
  if (!isEvidencePath(path, org.brand.id)) return new Response("Not found", { status: 404 });
  const supabase = await createClient({ orgId: org.brand.id });
  const { data, error } = await supabase.storage.from("evidence").createSignedUrl(path, 300);
  if (error || !data) return new Response("Not found", { status: 404 });
  return Response.redirect(data.signedUrl, 302);
}
