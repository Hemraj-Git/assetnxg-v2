import type { NextRequest } from "next/server";
import { getOrgContext, isAdmin } from "@/lib/auth";
import { todayIso } from "@/lib/dates";
import { parseCodes, type QrKind } from "@/lib/qr";
import { buildQrPdf } from "@/lib/qr-pdf";
import { requestOrigin } from "@/lib/request-origin";
import { createClient } from "@/lib/supabase/server";
import { loadLabels } from "../../../admin/qr-codes/data";

// The QR sheets as a PDF download. Admins only; downloading records the
// print date. ?kind=room|asset&codes=ROM-0001,… (up to 400).

const LOGO_MAX_BYTES = 1024 * 1024;

export async function GET(request: NextRequest) {
  const org = await getOrgContext();
  if (org.status === "signed-out") return Response.redirect(new URL("/sign-in", request.url), 307);
  if (org.status !== "ok" || !isAdmin(org.roles)) return new Response("Not found", { status: 404 });

  const params = request.nextUrl.searchParams;
  const kind: QrKind = params.get("kind") === "room" ? "room" : "asset";
  const codes = parseCodes(params.get("codes") ?? "");
  const supabase = await createClient({ orgId: org.brand.id });
  const items = await loadLabels(supabase, org.brand.id, kind, codes);
  if (items.length === 0) return new Response("Nothing to print. Choose rooms or assets first.", { status: 400 });

  const [origin, logo] = await Promise.all([requestOrigin(), kind === "room" ? fetchLogo(org.brand.logoUrl) : null]);
  const bytes = await buildQrPdf(kind, items, { name: org.brand.name, shortName: org.brand.shortName, logo }, origin);

  // Recorded once the file is made; a failure here doesn't stop the download.
  await supabase.rpc("mark_qr_printed", { p_org: org.brand.id, p_kind: kind, p_ids: items.map((i) => i.id) });

  const name = `qr-${kind === "room" ? "room-placards" : "asset-labels"}-${todayIso(org.timeZone)}.pdf`;
  return new Response(new Blob([bytes as BlobPart], { type: "application/pdf" }), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "private, no-store",
    },
  });
}

/** The client's logo (our own public "branding" bucket, 1 MB at most). */
async function fetchLogo(url: string | null): Promise<Uint8Array | null> {
  if (!url) return null;
  try {
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) return null;
    const bytes = new Uint8Array(await res.arrayBuffer());
    return bytes.length <= LOGO_MAX_BYTES ? bytes : null;
  } catch {
    return null;
  }
}
