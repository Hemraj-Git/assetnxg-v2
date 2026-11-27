import { describe, expect, it } from "vitest";
import type { AssetField } from "@/lib/categories";
import { NEW, initialPick, pickProblem, sameAsPrevious, summaryRow, type InventoryLists } from "@/lib/inventory-steps";

const brightness: AssetField = { key: "lumens", label: "Brightness", type: "number", unit: "lm", required: true };
const madeOn: AssetField = { key: "made_on", label: "Made on", type: "date", unit: null, required: false };

const lists: InventoryLists = {
  categories: [
    { id: "c1", name: "Audio-visual" },
    { id: "c2", name: "Consumables" },
  ],
  subCategories: [
    { id: "s1", name: "Projectors", categoryId: "c1", fields: [brightness, madeOn] },
    { id: "s2", name: "Printer supplies", categoryId: "c2", fields: [] },
  ],
  items: [{ id: "i1", label: "Toner 88A (INV-0003)", subCategoryId: "s2", quantity: 12, specValues: {} }],
};

describe("initialPick", () => {
  it("starts a new item named after the PO line", () => {
    expect(initialPick("  Projector  ", null, lists)).toEqual({
      categoryId: "",
      subCategoryId: "",
      spareId: NEW,
      newName: "Projector",
      spec: {},
      later: false,
    });
  });
  it("goes where an earlier delivery of the line went", () => {
    const p = initialPick("Toner", "i1", lists);
    expect([p.categoryId, p.subCategoryId, p.spareId]).toEqual(["c2", "s2", "i1"]);
  });
});

describe("sameAsPrevious", () => {
  it("copies the category and sub-category, keeps this item's name", () => {
    const prev = { ...initialPick("Projector", null, lists), categoryId: "c1", subCategoryId: "s1", spec: { lumens: "4000" } };
    const next = sameAsPrevious(initialPick("Projector screen", null, lists), prev);
    expect(next).toMatchObject({ categoryId: "c1", subCategoryId: "s1", spareId: NEW, newName: "Projector screen", spec: {} });
  });
});

describe("pickProblem", () => {
  const base = initialPick("Projector", null, lists);
  it("asks for the category, then the sub-category", () => {
    expect(pickProblem(base, lists)).toBe("Choose the category.");
    expect(pickProblem({ ...base, categoryId: "c1" }, lists)).toBe("Choose the sub-category.");
  });
  it("checks the sub-category's required extra fields and their types", () => {
    const p = { ...base, categoryId: "c1", subCategoryId: "s1" };
    expect(pickProblem(p, lists)).toBe("Fill in “Brightness”.");
    expect(pickProblem({ ...p, spec: { lumens: "bright" } }, lists)).toBe("“Brightness” must be a number.");
    expect(pickProblem({ ...p, spec: { lumens: "4,000", made_on: "31-02-2026" } }, lists)).toBe("Enter “Made on” as DD-MM-YYYY.");
    expect(pickProblem({ ...p, spec: { lumens: "4,000" } }, lists)).toBeNull();
  });
  it("needs a name for a new item; an existing item needs nothing more", () => {
    expect(pickProblem({ ...base, categoryId: "c2", subCategoryId: "s2", newName: " " }, lists)).toBe("Enter the item's name in the inventory.");
    expect(pickProblem({ ...base, categoryId: "c2", subCategoryId: "s2", spareId: "i1" }, lists)).toBeNull();
  });
});

describe("summaryRow", () => {
  it("shows the stock change for an existing item", () => {
    const p = { ...initialPick("Toner", "i1", lists) };
    expect(summaryRow(p, 5, lists)).toEqual({ target: "Toner 88A (INV-0003)", place: "Consumables › Printer supplies", stock: "12 → 17", later: false });
  });
  it("names a new item, and marks one left for later", () => {
    const p = { ...initialPick("Projector", null, lists), categoryId: "c1", subCategoryId: "s1" };
    expect(summaryRow(p, 2, lists).target).toBe("New: Projector");
    expect(summaryRow({ ...p, later: true }, 2, lists)).toMatchObject({ target: "Later", later: true });
  });
});
