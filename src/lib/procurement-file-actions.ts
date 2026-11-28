"use server";

import { refresh } from "next/cache";
import { requireModule, requireProcurementDesk } from "@/lib/auth";
import { plainDbError } from "@/lib/db-errors";
import { TRY_AGAIN, isId } from "@/lib/form-actions";
import {
  PROCUREMENT_FILE_KINDS,
  PROCUREMENT_FILE_TABLES,
  PROCUREMENT_FILE_TYPES,
  fileProblem,
  type ProcurementFileKind,
  type ProcurementFileTable,
} from "@/lib/procurement-files";

export type UploadTicket = { error: string | null; path: string | null; url: string | null };

/** The procurement roles add files. The requester may add photos of a
 *  service they are checking (owner, 28-11-2026); the database and storage
 *  decide that, so here they only need procurement switched on. */
async function fileAccess(servicePhoto: boolean) {
  return servicePhoto ? requireModule("procurement") : requireProcurementDesk();
}
export type FileResult = { error: string | null; success: string | null };

/** A one-time signed link to upload one file into this client's folder.
 *  Storage checks the type and size again; attaching checks it was this
 *  person who uploaded it. */
export async function prepareProcurementUpload(input: {
  table: ProcurementFileTable;
  recordId: string;
  type: string;
  size: number;
  /** A photo: the requester may add one to a service they are checking (storage decides). */
  photo?: boolean;
}): Promise<UploadTicket> {
  const { ctx, supabase } = await fileAccess(input?.table === "purchase_orders" && input?.photo === true);
  const fail = (error: string): UploadTicket => ({ error, path: null, url: null });
  if (!(PROCUREMENT_FILE_TABLES as readonly string[]).includes(input?.table) || !isId(input?.recordId)) return fail("A file can't be added here.");
  const problem = fileProblem({ type: String(input.type), size: Number(input.size) });
  if (problem) return fail(problem);
  const path = `${ctx.brand.id}/${input.table}/${input.recordId}/${crypto.randomUUID()}.${PROCUREMENT_FILE_TYPES[input.type]}`;
  const { data, error } = await supabase.storage.from("procurement").createSignedUploadUrl(path);
  if (error || !data) return fail("Couldn't start the upload. Try again.");
  return { error: null, path, url: data.signedUrl };
}

/** Put an uploaded file on its record. */
export async function attachProcurementFile(input: {
  table: ProcurementFileTable;
  recordId: string;
  kind: ProcurementFileKind;
  path: string;
  name: string;
  size: number;
  type: string;
}): Promise<FileResult> {
  const { ctx, supabase } = await fileAccess(input?.table === "purchase_orders" && input?.kind === "photo");
  if (!(PROCUREMENT_FILE_KINDS as readonly string[]).includes(input?.kind) || !isId(input?.recordId)) return { error: TRY_AGAIN, success: null };
  const { error } = await supabase.rpc("attach_procurement_file", {
    p_org: ctx.brand.id,
    p_table: input.table,
    p_id: input.recordId,
    p_kind: input.kind,
    p_path: input.path,
    p_name: String(input.name ?? "").slice(0, 200),
    p_size: Math.max(1, Math.round(Number(input.size) || 1)),
    p_type: String(input.type),
  });
  if (error) return { error: plainDbError(error, TRY_AGAIN), success: null };
  refresh();
  return { error: null, success: "File added." };
}

export async function removeProcurementFile(id: string): Promise<FileResult> {
  const { ctx, supabase } = await requireProcurementDesk();
  if (!isId(id)) return { error: TRY_AGAIN, success: null };
  const { error } = await supabase.rpc("remove_procurement_file", { p_org: ctx.brand.id, p_id: id });
  if (error) return { error: plainDbError(error, TRY_AGAIN), success: null };
  refresh();
  return { error: null, success: "File removed. It stays on record, marked removed." };
}
