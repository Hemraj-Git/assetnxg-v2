import { parseSpecInputs } from "@/lib/assets";
import type { AssetField } from "@/lib/categories";

// "Add to inventory", one item at a time (owner, 27-11-2026): for each
// accepted item of a delivery, a category → sub-category → an existing
// inventory item or a new one with the sub-category's extra fields. Items
// can be left for later. Pure, so the steps are unit-tested.

/** "+ New …" in a list. */
export const NEW = "__new";

export type InventoryLists = {
  categories: { id: string; name: string }[];
  subCategories: { id: string; name: string; categoryId: string; fields: AssetField[] }[];
  items: { id: string; label: string; subCategoryId: string; quantity: number; specValues: Record<string, unknown> }[];
};

export type ItemPick = {
  categoryId: string;
  subCategoryId: string;
  /** An existing inventory item's id, or NEW. */
  spareId: string;
  newName: string;
  /** The extra fields as typed, by field key. */
  spec: Record<string, string>;
  /** Left for later: stays on the "to add" list. */
  later: boolean;
};

/** Where a line starts: where an earlier delivery of it went, if any. */
export function initialPick(description: string, knownSpareId: string | null, lists: InventoryLists): ItemPick {
  const known = knownSpareId ? lists.items.find((s) => s.id === knownSpareId) : undefined;
  const sub = known ? lists.subCategories.find((s) => s.id === known.subCategoryId) : undefined;
  return {
    categoryId: sub?.categoryId ?? "",
    subCategoryId: sub?.id ?? "",
    spareId: known && sub ? known.id : NEW,
    newName: description.trim().slice(0, 120),
    spec: {},
    later: false,
  };
}

/** "Same as the previous item": its category and sub-category (a new item
 *  under it, keeping this item's own name). */
export function sameAsPrevious(current: ItemPick, previous: ItemPick): ItemPick {
  return { ...current, categoryId: previous.categoryId, subCategoryId: previous.subCategoryId, spareId: NEW, spec: {}, later: false };
}

/** What is missing on this step, in plain words, or null. */
export function pickProblem(pick: ItemPick, lists: InventoryLists): string | null {
  if (!pick.categoryId) return "Choose the category.";
  if (!pick.subCategoryId) return "Choose the sub-category.";
  if (pick.spareId !== NEW) {
    return lists.items.some((s) => s.id === pick.spareId) ? null : "Choose the inventory item again.";
  }
  if (!pick.newName.trim()) return "Enter the item's name in the inventory.";
  const fields = lists.subCategories.find((s) => s.id === pick.subCategoryId)?.fields ?? [];
  const parsed = parseSpecInputs(fields, (key) => pick.spec[key] ?? "");
  return parsed.ok ? null : parsed.error;
}

export type SummaryRow = {
  /** What it goes into: "New: Projector 4000 lm" / "Toner 88A (INV-0003)". */
  target: string;
  /** Category › Sub-category. */
  place: string;
  /** "12 → 17" for an existing item; null for a new one. */
  stock: string | null;
  later: boolean;
};

/** The last step's table, one row per item. */
export function summaryRow(pick: ItemPick, accepted: number, lists: InventoryLists): SummaryRow {
  const sub = lists.subCategories.find((s) => s.id === pick.subCategoryId);
  const cat = lists.categories.find((c) => c.id === pick.categoryId);
  const place = [cat?.name, sub?.name].filter(Boolean).join(" › ");
  if (pick.later) return { target: "Later", place, stock: null, later: true };
  if (pick.spareId === NEW) return { target: `New: ${pick.newName.trim()}`, place, stock: null, later: false };
  const item = lists.items.find((s) => s.id === pick.spareId);
  return {
    target: item?.label ?? "An inventory item",
    place,
    stock: item ? `${item.quantity.toLocaleString("en-IN")} → ${(item.quantity + accepted).toLocaleString("en-IN")}` : null,
    later: false,
  };
}
