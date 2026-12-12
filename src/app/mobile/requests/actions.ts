"use server";

import { refresh } from "next/cache";
import { requireMember } from "@/lib/auth";
import { SLA_PRIORITIES, type SlaPriority } from "@/lib/categories";
import { plainDbError } from "@/lib/db-errors";
import { isEvidencePath } from "@/lib/evidence";
import { firstIssue } from "@/lib/schemas/common";
import { fieldRequestSchema } from "@/lib/schemas/request";
import { TRY_AGAIN, isId } from "@/lib/form-actions";
import { requestModule } from "@/lib/service-requests";

// Raising a request from the phone (any member, guests too). The database
// stamps who raised it, locks the priority from the asset, sets the
// deadline, numbers it and tells the Admins; photos are attached once, the
// person's own uploads only.

export async function raiseFieldRequest(input: {
  kind: string;
  roomId: string;
  assetId: string;
  title: string;
  description: string;
  priority: string;
  photos: string[];
}): Promise<{ error: string | null; id: string | null; code: string | null }> {
  const { ctx, supabase } = await requireMember();
  const no = (error: string) => ({ error, id: null, code: null });
  // The same rules as the forms (src/lib/schemas/request.ts).
  const checked = fieldRequestSchema().safeParse({
    kind: input.kind,
    roomId: String(input.roomId ?? ""),
    assetId: String(input.assetId ?? ""),
    priority: (SLA_PRIORITIES as readonly string[]).includes(input.priority) ? input.priority : "medium",
    title: String(input.title ?? ""),
    description: String(input.description ?? ""),
  });
  if (!checked.success) return no(firstIssue(checked.error));
  if (!ctx.modules.includes(requestModule(checked.data.kind))) return no(TRY_AGAIN);
  if (!isId(input.roomId)) return no("Choose the room.");
  if (input.assetId && !isId(input.assetId)) return no("Choose the equipment from the list.");
  const description = checked.data.description.trim();
  const title = checked.data.title.trim();
  const priority: SlaPriority = checked.data.priority;
  const photos = (Array.isArray(input.photos) ? input.photos : []).slice(0, 3);
  if (!photos.every((p) => isEvidencePath(p, ctx.brand.id))) return no("Take the photos again.");

  const { data, error } = await supabase
    .from("service_requests")
    .insert({
      organization_id: ctx.brand.id,
      kind: checked.data.kind,
      room_id: input.roomId,
      asset_id: checked.data.kind === "maintenance" && input.assetId ? input.assetId : null,
      title,
      description,
      priority,
    })
    .select("id, code")
    .single();
  if (error) return no(plainDbError(error, TRY_AGAIN));
  if (photos.length) {
    const att = await supabase.rpc("field_attach_request_photos", { p_org: ctx.brand.id, p_request: data.id, p_paths: photos });
    // The request is raised either way; a photo problem is said, not fatal.
    if (att.error) {
      refresh();
      return { error: `${data.code} was raised, but the photos couldn't be added: ${plainDbError(att.error, TRY_AGAIN)}`, id: data.id, code: data.code };
    }
  }
  refresh();
  return { error: null, id: data.id, code: data.code };
}


/** Rooms matching a search, for the new-request form (field_find: guests too). */
export async function findRooms(q: string): Promise<{ id: string; code: string; name: string; place: string }[]> {
  const { ctx, supabase } = await requireMember();
  const { data } = await supabase.rpc("field_find", { p_org: ctx.brand.id, p_kind: "room", p_q: typeof q === "string" ? q.slice(0, 60) : "" });
  return data ?? [];
}

/** A room's equipment and each one's locked priority, for the form. */
export async function roomEquipment(roomId: string): Promise<{ id: string; code: string; name: string }[]> {
  const { ctx, supabase } = await requireMember();
  if (!isId(roomId)) return [];
  const { data } = await supabase.rpc("field_place", { p_org: ctx.brand.id, p_kind: "room", p_ref: roomId });
  const assets = (data as { assets?: { id: string; code: string; name: string }[] } | null)?.assets;
  return Array.isArray(assets) ? assets : [];
}

/** An asset's priority, when its asset or sub-category sets one (locked). */
export async function assetPriority(assetId: string): Promise<string | null> {
  const { ctx, supabase } = await requireMember();
  if (!isId(assetId)) return null;
  const { data } = await supabase.rpc("field_place", { p_org: ctx.brand.id, p_kind: "asset", p_ref: assetId });
  return (data as { priority?: string | null } | null)?.priority ?? null;
}
