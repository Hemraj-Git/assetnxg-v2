"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { ASSET_STATUSES, parseSpecInputs, type AssetStatus } from "@/lib/assets";
import { requireAdmin } from "@/lib/auth";
import { SLA_PRIORITIES, storedAssetFields, type SlaPriority } from "@/lib/categories";
import { saveContract } from "@/app/admin/contracts/actions";
import { linkDocuments, saveDocument } from "@/app/admin/documents/actions";
import { startSchedules } from "@/app/admin/work-orders/schedule-actions";
import { NO_EXTRAS, readExtras, type AssetExtras } from "@/lib/asset-extras";
import { daysBetween, parseDisplayDate, todayIso } from "@/lib/dates";
import { plainDbError } from "@/lib/db-errors";
import { TRY_AGAIN, fail, initialActionState, isId, ok, optionalId, optionalNumber, text, type ActionState } from "@/lib/form-actions";

// Assets (Admins only). The database numbers them (AST-), checks the
// specifications against the sub-category, locks the installation date,
// checks the dates and same-client links, and logs every change.

export type { ActionState };

const GONE = "This asset was changed or removed meanwhile. Refresh the page.";

const schema = z.object({
  name: z.string().min(1, "Enter the asset's name.").max(120, "Keep the name under 120 characters."),
  manufacturer: z.string().max(80, "Keep the manufacturer under 80 characters."),
  model: z.string().max(80, "Keep the model under 80 characters."),
  serial_no: z.string().max(80, "Keep the serial number under 80 characters."),
  notes: z.string().max(1000, "Keep the note under 1,000 characters."),
});

function dateField(formData: FormData, name: string, label: string): { value: string | null } | { error: string } {
  const raw = text(formData, name);
  if (!raw) return { value: null };
  const iso = parseDisplayDate(raw);
  return iso ? { value: iso } : { error: `Enter the ${label} as DD-MM-YYYY.` };
}

/** Add (id = null) or edit an asset. Adding opens the new asset's page. */
export async function saveAsset(id: string | null, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const { ctx, supabase } = await requireAdmin();
  if (id !== null && !isId(id)) return fail(TRY_AGAIN);

  const parsed = schema.safeParse({
    name: text(formData, "name"),
    manufacturer: text(formData, "manufacturer"),
    model: text(formData, "model"),
    serial_no: text(formData, "serial_no"),
    notes: text(formData, "notes"),
  });
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Check the details.");

  const subCategoryId = optionalId(formData, "sub_category_id");
  if (!subCategoryId) return fail("Choose a sub-category. It decides the specifications.");
  const roomId = optionalId(formData, "room_id");
  if (!roomId) return fail("Choose the room or area where the asset is.");
  const vendorId = optionalId(formData, "purchased_from_id");
  const assignedTo = optionalId(formData, "assigned_to");
  if (vendorId === undefined || assignedTo === undefined) return fail("Choose from the lists.");

  const rawPriority = text(formData, "sla_priority");
  if (rawPriority && !(SLA_PRIORITIES as readonly string[]).includes(rawPriority)) return fail("Choose a priority from the list.");
  const priority = (rawPriority || null) as SlaPriority | null;

  const price = optionalNumber(formData, "price");
  if (price === undefined || (price !== null && price > 999_999_999_999)) return fail("Enter the price as a number, without the ₹ sign.");

  // The form no longer asks for "Last serviced" (owner, 10-12-2026); an older
  // asset keeps the date it has.
  const purchase = dateField(formData, "purchase_date", "purchase date");
  const installation = dateField(formData, "installation_date", "installation date");
  for (const d of [purchase, installation]) if ("error" in d) return fail(d.error);
  const p = (purchase as { value: string | null }).value;
  const i = (installation as { value: string | null }).value;
  const today = todayIso(ctx.timeZone);
  if (p && daysBetween(today, p) > 0) return fail("The purchase date can't be after today.");
  if (i && daysBetween(today, i) > 0) return fail("The installation date can't be after today.");
  if (p && i && daysBetween(p, i) < 0) return fail("The installation date can't be before the purchase date.");

  // Specifications: the chosen sub-category's fields (read here, checked
  // again by the database).
  const sub = await supabase
    .from("sub_categories")
    .select("asset_fields")
    .eq("id", subCategoryId)
    .eq("organization_id", ctx.brand.id)
    .maybeSingle();
  if (sub.error || !sub.data) return fail("Choose a sub-category from the list.");
  const specs = parseSpecInputs(storedAssetFields(sub.data.asset_fields), (key) => text(formData, `spec:${key}`));
  if (!specs.ok) return fail(specs.error);

  // The main photo: uploaded to this client's folder ("" removes it on edit).
  const photo = text(formData, "photo_path");
  if (photo && !photo.startsWith(`${ctx.brand.id}/assets/`)) return fail("Upload the photo again.");

  // A new asset's warranty, AMC, schedules and documents, checked before it
  // is created (the database and the normal actions check them again).
  const extras = id === null ? readExtras(formData.get("extras"), today) : { extras: NO_EXTRAS };
  if ("error" in extras) return fail(extras.error);

  const values = {
    name: parsed.data.name,
    photo_path: photo || null,
    sub_category_id: subCategoryId,
    room_id: roomId,
    sla_priority: priority,
    manufacturer: parsed.data.manufacturer || null,
    model: parsed.data.model || null,
    serial_no: parsed.data.serial_no || null,
    price,
    purchase_date: p,
    purchased_from_id: vendorId,
    assigned_to: assignedTo,
    spec_values: specs.values,
    notes: parsed.data.notes || null,
  };

  if (id === null) {
    const { data, error } = await supabase
      .from("assets")
      .insert({ ...values, installation_date: i, organization_id: ctx.brand.id })
      .select("id, code")
      .single();
    if (error) return fail(plainDbError(error, TRY_AGAIN));
    // Registered from equipment received on a purchase order: link it, and
    // its warranty becomes a warranty contract (procurement, 5.8).
    const line = text(formData, "receipt_line");
    let receipt = "";
    if (line && isId(line)) {
      const linked = await supabase.rpc("link_receipt_asset", { p_org: ctx.brand.id, p_line: line, p_asset: data.id });
      if (linked.error) receipt = "&receipt=not-linked";
    }
    const notDone = await addExtras(ctx.brand.id, data.id, extras.extras);
    redirect(`/admin/assets/${data.code}?added=1${receipt}${notDone.length ? `&notdone=${encodeURIComponent(notDone.join(" · ").slice(0, 900))}` : ""}`);
  }

  // The installation date is locked once set (the database keeps the old
  // one); send it only when it was empty.
  const { data, error } = await supabase
    .from("assets")
    .update(i ? { ...values, installation_date: i } : values)
    .eq("id", id)
    .eq("organization_id", ctx.brand.id)
    .select("code");
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  if (!data?.length) return fail(GONE);
  redirect(`/admin/assets/${data[0].code}?saved=1`);
}

/** After a new asset is created: its warranty and AMC, schedules and
 *  documents, each through the action its own screen uses. They don't depend
 *  on each other, so they run at the same time: one after another, each
 *  action's own sign-in check made adding an asset with a warranty and three
 *  checklists take over 10 seconds on the live site, and it was cut off
 *  (the asset saved, but an error page showed). Returns what didn't go
 *  through, in plain words and in a fixed order, for the asset's page. */
async function addExtras(orgId: string, assetId: string, x: AssetExtras): Promise<string[]> {
  const { supabase } = await requireAdmin();
  const contract = async (label: string, fields: Record<string, string>): Promise<string[]> => {
    const fd = new FormData();
    for (const [k, v] of Object.entries(fields)) fd.set(k, v);
    fd.append("asset_ids", assetId);
    const r = await saveContract(null, null, initialActionState, fd);
    return r.error ? [`${label}: ${r.error}`] : [];
  };
  // The warranty and the extended warranty are two contracts; the extended
  // one starts after the warranty ends, so they never overlap.
  const cover = async (label: string, kind: "warranty" | "extended_warranty", w: AssetExtras["warranty"]): Promise<string[]> => {
    if (!w) return [];
    return contract(label, { kind, vendor_id: w.vendorId ?? "", contract_no: w.contractNo, starts_on: w.startsOn, ends_on: w.endsOn, cost: "", visits_per_year: "", coverage: "" });
  };
  const amc = async (): Promise<string[]> => {
    if (x.amc?.mode === "new") {
      const a = x.amc;
      return contract("AMC", { kind: a.kind, vendor_id: a.vendorId, contract_no: a.contractNo, starts_on: a.startsOn, ends_on: a.endsOn, cost: a.cost, visits_per_year: a.visits, coverage: "" });
    }
    if (x.amc?.mode !== "existing") return [];
    const { data: c } = await supabase.from("contracts").select("id, code, kind, asset_ids").eq("organization_id", orgId).eq("id", x.amc.contractId).maybeSingle();
    if (!c || (c.kind !== "amc" && c.kind !== "camc")) return ["AMC: that contract isn't there any more. Add it from Warranty & AMC."];
    const { error } = await supabase.from("contracts").update({ asset_ids: [...new Set([...c.asset_ids, assetId])] }).eq("id", c.id).eq("organization_id", orgId);
    return error ? [`AMC ${c.code}: ${plainDbError(error, TRY_AGAIN)}`] : [];
  };
  const schedule = async ({ templateId, firstDue }: AssetExtras["schedules"][number]): Promise<string[]> => {
    const r = await startSchedules(templateId, [assetId], firstDue);
    if (r.error) return [`Schedule: ${r.error}`];
    return r.lines[0] && r.lines[0].result !== "Scheduled" ? [`Schedule: ${r.lines[0].result}`] : [];
  };
  const library = async (): Promise<string[]> => {
    if (!x.documents.libraryIds.length) return [];
    const r = await linkDocuments("asset", assetId, x.documents.libraryIds, true);
    return r.error ? [`Documents from the library: ${r.error}`] : [];
  };
  const upload = async (u: AssetExtras["documents"]["uploads"][number]): Promise<string[]> => {
    const fd = new FormData();
    fd.set("title", u.title);
    fd.set("doc_type", u.docType);
    fd.set("file_path", u.path);
    fd.set("file_name", u.fileName);
    fd.append("asset_ids", assetId);
    const r = await saveDocument(null, initialActionState, fd);
    return r.error ? [`${u.title}: ${r.error}`] : [];
  };
  const results = await Promise.all([
    cover("Warranty", "warranty", x.warranty),
    cover("Extended warranty", "extended_warranty", x.extended),
    amc(),
    ...x.schedules.map(schedule),
    library(),
    ...x.documents.uploads.map(upload),
  ]);
  return results.flat();
}

export type PhotoTicket = { error: string | null; path: string | null; url: string | null; contentType: string | null };

const PHOTO_TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

/** Step 1 of a photo upload: where to put it, and a one-time signed link
 *  (the file goes straight from the browser to the private bucket). */
export async function prepareAssetPhoto(file: { name: string; type: string; size: number }): Promise<PhotoTicket> {
  const { ctx, supabase } = await requireAdmin();
  const type = typeof file?.type === "string" ? file.type : "";
  const size = typeof file?.size === "number" ? file.size : 0;
  const none = { path: null, url: null, contentType: null };
  if (!PHOTO_TYPES[type]) return { error: "Choose a photo (JPEG, PNG or WebP).", ...none };
  if (size <= 0 || size > 10 * 1024 * 1024) return { error: "The photo can be up to 10 MB.", ...none };
  const path = `${ctx.brand.id}/assets/${crypto.randomUUID()}.${PHOTO_TYPES[type]}`;
  const { data, error } = await supabase.storage.from("asset-photos").createSignedUploadUrl(path);
  if (error || !data) return { error: "Couldn't start the upload. Try again in a moment.", ...none };
  return { error: null, path, url: data.signedUrl, contentType: type };
}

/** Change the status of one or many assets. Retiring takes a reason. */
export async function setAssetStatus(ids: string[], status: AssetStatus, reason: string): Promise<ActionState> {
  const { ctx, supabase } = await requireAdmin();
  if (!Array.isArray(ids) || ids.length === 0 || ids.length > 500 || !ids.every(isId)) return fail(TRY_AGAIN);
  if (!ASSET_STATUSES.includes(status)) return fail("Choose a status from the list.");
  const why = typeof reason === "string" ? reason.trim() : "";
  if (status === "retired" && !why) return fail("Say why the asset is being retired.");
  if (why.length > 200) return fail("Keep the reason under 200 characters.");

  const { data, error } = await supabase
    .from("assets")
    .update({ status, retire_reason: status === "retired" ? why : null })
    .in("id", ids)
    .eq("organization_id", ctx.brand.id)
    .select("id");
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  if (!data || data.length !== ids.length) {
    refresh();
    return fail(`${data?.length ?? 0} of ${ids.length} assets were changed; the others were changed or removed meanwhile.`);
  }
  refresh();
  return ok(ids.length === 1 ? "Status changed." : `Status changed for ${ids.length} assets.`);
}

/** Delete an asset added by mistake. Assets in use are retired instead. */
export async function deleteAsset(id: string): Promise<ActionState> {
  const { ctx, supabase } = await requireAdmin();
  if (!isId(id)) return fail(TRY_AGAIN);
  const { data, error } = await supabase
    .from("assets")
    .delete()
    .eq("id", id)
    .eq("organization_id", ctx.brand.id)
    .select("id");
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  if (!data?.length) return fail(GONE);
  redirect("/admin/assets?deleted=1");
}
