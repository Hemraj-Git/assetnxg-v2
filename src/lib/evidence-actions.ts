"use server";

import { requireMember } from "@/lib/auth";
import { EVIDENCE_MAX_BYTES, EVIDENCE_TABLES, EVIDENCE_TYPES, type EvidenceTable } from "@/lib/evidence";
import { isId } from "@/lib/form-actions";

export type EvidenceTicket = { error: string | null; path: string | null; url: string | null; contentType: string | null };

/** A one-time signed link to upload one photo into this client's folder.
 *  Storage checks the type and size again; the record's own save checks the
 *  photo was uploaded by the person saving it. */
export async function prepareEvidenceUpload(input: { table: EvidenceTable; recordId: string; type: string; size: number }): Promise<EvidenceTicket> {
  const { ctx, supabase } = await requireMember();
  const fail = (error: string): EvidenceTicket => ({ error, path: null, url: null, contentType: null });
  if (!(EVIDENCE_TABLES as readonly string[]).includes(input?.table) || !isId(input?.recordId)) return fail("That photo can't be added here.");
  const ext = EVIDENCE_TYPES[input.type];
  if (!ext) return fail("Take a photo (JPEG, PNG or WebP).");
  if (typeof input.size !== "number" || input.size <= 0 || input.size > EVIDENCE_MAX_BYTES) return fail("That photo is too large. Photos can be up to 10 MB.");
  const path = `${ctx.brand.id}/${input.table}/${input.recordId}/${crypto.randomUUID()}.${ext}`;
  const { data, error } = await supabase.storage.from("evidence").createSignedUploadUrl(path);
  if (error || !data) return fail("Couldn't start the upload. Check your connection and try again.");
  return { error: null, path, url: data.signedUrl, contentType: input.type };
}
