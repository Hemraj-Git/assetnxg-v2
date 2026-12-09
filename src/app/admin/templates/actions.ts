"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { plainDbError } from "@/lib/db-errors";
import { TRY_AGAIN, fail, isId, ok, text, type ActionState } from "@/lib/form-actions";
import type { AppModule } from "@/lib/modules";
import { REPEATS, kindsFor, parseChecklistItems, type ChecklistItem, type ChecklistKind, type RepeatInterval } from "@/lib/templates";

// Checklist templates (Admins only, with the Maintenance or Inspections
// module). The database checks the items again, keeps the kind, bumps the
// version when the checklist changes, refuses deleting a template in use,
// and logs every change.

export type { ActionState };

/** The form's template, checked (the database checks the items again). */
type TemplateValues = { title: string; description: string | null; repeats: RepeatInterval; items: ChecklistItem[] };

function readTemplate(
  kind: ChecklistKind,
  modules: readonly AppModule[],
  formData: FormData,
): { error: string } | { values: TemplateValues; duplicate: string } {
  if (!kindsFor(modules).includes(kind)) return { error: "This kind of template isn't switched on for your organisation." };
  const parsed = z
    .object({
      title: z.string().min(1, "Enter the template's title.").max(120, "Keep the title under 120 characters."),
      description: z.string().max(300, "Keep the description under 300 characters."),
    })
    .safeParse({ title: text(formData, "title"), description: text(formData, "description") });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the details." };
  const repeats = text(formData, "repeats") as RepeatInterval;
  if (!REPEATS.includes(repeats)) return { error: "Choose how often it repeats." };
  const items = parseChecklistItems(formData.get("items"));
  if (!items.ok) return { error: items.error };
  return {
    values: { title: parsed.data.title, description: parsed.data.description || null, repeats, items: items.items },
    duplicate: `There is already a ${kind === "pm" ? "PM" : "inspection"} template called “${parsed.data.title}”.`,
  };
}

/** A template made inside another screen, as it comes back to it. */
export type InlineTemplate = { id: string; title: string; kind: ChecklistKind; repeats: RepeatInterval; items: number };

/** Add a template from inside another screen (the asset wizard's modal):
 *  the same checks, and the new template comes back instead of opening it. */
export async function createTemplateInline(
  kind: ChecklistKind,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState & { template?: InlineTemplate }> {
  const { ctx, supabase } = await requireAdmin();
  const read = readTemplate(kind, ctx.modules, formData);
  if ("error" in read) return fail(read.error);
  const { data, error } = await supabase
    .from("checklist_templates")
    .insert({ ...read.values, kind, organization_id: ctx.brand.id })
    .select("id, title")
    .single();
  if (error) return fail(plainDbError(error, TRY_AGAIN, read.duplicate));
  return {
    ...ok(`${data.title} created.`),
    template: { id: data.id, title: data.title, kind, repeats: read.values.repeats, items: read.values.items.length },
  };
}

/** Add (id = null) or edit a template; opens the template afterwards. */
export async function saveTemplate(
  id: string | null,
  kind: ChecklistKind,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const { ctx, supabase } = await requireAdmin();
  if (id !== null && !isId(id)) return fail(TRY_AGAIN);
  const read = readTemplate(kind, ctx.modules, formData);
  if ("error" in read) return fail(read.error);
  const { values, duplicate } = read;

  if (id === null) {
    const { data, error } = await supabase
      .from("checklist_templates")
      .insert({ ...values, kind, organization_id: ctx.brand.id })
      .select("id")
      .single();
    if (error) return fail(plainDbError(error, TRY_AGAIN, duplicate));
    redirect(`/admin/templates/${data.id}?added=1`);
  }

  const { data, error } = await supabase
    .from("checklist_templates")
    .update(values)
    .eq("id", id)
    .eq("organization_id", ctx.brand.id)
    .select("id");
  if (error) return fail(plainDbError(error, TRY_AGAIN, duplicate));
  if (!data?.length) return fail("This template was changed or removed meanwhile. Refresh the page.");
  redirect(`/admin/templates/${id}?saved=1`);
}

export async function deleteTemplate(id: string): Promise<ActionState> {
  const { ctx, supabase } = await requireAdmin();
  if (!isId(id)) return fail(TRY_AGAIN);
  const { data, error } = await supabase
    .from("checklist_templates")
    .delete()
    .eq("id", id)
    .eq("organization_id", ctx.brand.id)
    .select("kind");
  if (error) return fail(plainDbError(error, TRY_AGAIN));
  if (!data?.length) return fail("This template was changed or removed meanwhile. Refresh the page.");
  redirect(`/admin/templates?kind=${data[0].kind}&deleted=1`);
}
