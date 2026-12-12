"use server";

import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { plainDbError } from "@/lib/db-errors";
import { TRY_AGAIN, fail, isId, ok, type ActionState } from "@/lib/form-actions";
import type { AppModule } from "@/lib/modules";
import { firstIssueIn } from "@/lib/schemas/common";
import { templateSchema, type TemplateFormValues } from "@/lib/schemas/template";
import { kindsFor, parseChecklistItems, type ChecklistItem, type ChecklistKind, type RepeatInterval } from "@/lib/templates";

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
  input: TemplateFormValues,
): { error: string } | { values: TemplateValues; duplicate: string } {
  if (!kindsFor(modules).includes(kind)) return { error: "This kind of template isn't switched on for your organisation." };
  // The same rules as the editor (src/lib/schemas/template.ts).
  const parsed = templateSchema.safeParse(input);
  if (!parsed.success) return { error: firstIssueIn(parsed.error, { items: "Item" }) };
  const items = parseChecklistItems(
    parsed.data.items.map((i) => ({ key: i.key, text: i.text, instructions: i.instructions, response: i.response, unit: i.unit, mandatory: i.mandatory, photo_required: i.photo_required })),
  );
  if (!items.ok) return { error: items.error };
  const title = parsed.data.title.trim();
  return {
    values: { title, description: parsed.data.description.trim() || null, repeats: parsed.data.repeats as RepeatInterval, items: items.items },
    duplicate: `There is already a ${kind === "pm" ? "PM" : "inspection"} template called “${title}”.`,
  };
}

/** A template made inside another screen, as it comes back to it. */
export type InlineTemplate = { id: string; title: string; kind: ChecklistKind; repeats: RepeatInterval; items: number };

/** Add a template from inside another screen (the asset wizard's modal):
 *  the same checks, and the new template comes back instead of opening it. */
export async function createTemplateInline(kind: ChecklistKind, input: TemplateFormValues): Promise<ActionState & { template?: InlineTemplate }> {
  const { ctx, supabase } = await requireAdmin();
  const read = readTemplate(kind, ctx.modules, input);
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
export async function saveTemplate(id: string | null, kind: ChecklistKind, input: TemplateFormValues): Promise<ActionState> {
  const { ctx, supabase } = await requireAdmin();
  if (id !== null && !isId(id)) return fail(TRY_AGAIN);
  const read = readTemplate(kind, ctx.modules, input);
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
