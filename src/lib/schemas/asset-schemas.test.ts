import { describe, expect, it } from "vitest";
import type { AssetField } from "@/lib/categories";
import { NO_COVER, assetCoreSchema, assetFormSchema, assetProblems, assetStatusSchema, specProblem, type AssetFormValues } from "./asset";
import { deploySchema, spareSchema, stockSchema } from "./spare";
import { templateSchema } from "./template";

// Group 3 of the React Hook Form rollout: the asset wizard, spares and
// checklist templates. The rules are shared by each form and its action.

type Parseable = { safeParse: (v: unknown) => { success: boolean; error?: { issues: { message: string; path: PropertyKey[] }[] } } };
const ok = (s: Parseable, v: unknown) => s.safeParse(v).success;
const first = (s: Parseable, v: unknown) => s.safeParse(v).error?.issues[0];
const msg = (s: Parseable, v: unknown) => first(s, v)?.message;
const path = (s: Parseable, v: unknown) => first(s, v)?.path.join(".");

const TODAY = "2026-12-12";
const fields: AssetField[] = [
  { key: "capacity", label: "Capacity", type: "number", unit: "ton", required: true },
  { key: "made_on", label: "Made on", type: "date", unit: null, required: false },
];
const asset: AssetFormValues = {
  basics: { name: "Split AC", slaPriority: "", manufacturer: "", model: "", serialNo: "", price: "", purchaseDate: "", installationDate: "", assignedTo: "", notes: "" },
  categoryId: "c1",
  subId: "s1",
  purchasedFrom: "",
  campusId: "",
  buildingId: "",
  roomId: "r1",
  specs: { capacity: "1.5" },
  photoPath: "",
  warranty: NO_COVER,
  extended: NO_COVER,
  amcMode: "none",
  amcExisting: "",
  amc: { kind: "amc", vendorId: "", contractNo: "", startsOn: "", endsOn: "", cost: "" },
  chosen: null,
  libraryIds: [],
  uploads: [],
};
const ctx = { todayIso: TODAY, installationLocked: false, specFields: fields };

describe("asset wizard rules, step by step", () => {
  it("a complete asset has no problems", () => {
    const p = assetProblems(asset, ctx);
    expect(Object.values(p).every((e) => Object.keys(e).length === 0)).toBe(true);
    expect(ok(assetFormSchema(ctx), asset)).toBe(true);
  });
  it("step 1: name, category then sub-category, price, dates", () => {
    expect(assetProblems({ ...asset, basics: { ...asset.basics, name: " " } }, ctx).what.name).toBe("Enter the asset's name.");
    expect(assetProblems({ ...asset, categoryId: "" }, ctx).what.category_id).toBe("Choose a category.");
    expect(assetProblems({ ...asset, subId: "" }, ctx).what.sub_category_id).toBe("Choose a sub-category. It decides the specifications.");
    expect(assetProblems({ ...asset, basics: { ...asset.basics, price: "₹500" } }, ctx).what.price).toBe("Enter the price as a number, without the currency sign.");
    expect(assetProblems({ ...asset, basics: { ...asset.basics, purchaseDate: "13-12-2026" } }, ctx).what.purchase_date).toBe("The purchase date can't be after today.");
    expect(assetProblems({ ...asset, basics: { ...asset.basics, purchaseDate: "10-12-2026", installationDate: "09-12-2026" } }, ctx).what.installation_date).toMatch(/before the purchase date/);
  });
  it("a locked installation date isn't checked again", () => {
    const locked = { ...ctx, installationLocked: true, lockedInstallationIso: "2026-01-01" };
    expect(assetProblems({ ...asset, basics: { ...asset.basics, installationDate: "nonsense" } }, locked).what.installation_date).toBeUndefined();
  });
  it("steps 2 and 3: the room, and the sub-category's fields", () => {
    expect(assetProblems({ ...asset, roomId: "" }, ctx).where.room_id).toBe("Choose the room or area where the asset is.");
    expect(assetProblems({ ...asset, specs: {} }, ctx).specs["spec:capacity"]).toBe("Fill this in.");
    expect(assetProblems({ ...asset, specs: { capacity: "big" } }, ctx).specs["spec:capacity"]).toBe("Enter a number.");
    expect(assetProblems({ ...asset, specs: { capacity: "1", made_on: "2026-01-01" } }, ctx).specs["spec:made_on"]).toBe("Enter the date as DD-MM-YYYY.");
  });
  it("cover: warranty dates, AMC choice and vendor", () => {
    const w = { ...NO_COVER, on: true, startsOn: "", endsOn: "" };
    expect(assetProblems({ ...asset, warranty: w }, ctx).cover.w_starts).toBe("Enter the start date.");
    const auto = { ...asset, basics: { ...asset.basics, purchaseDate: "01-12-2026" }, warranty: { ...NO_COVER, on: true, startsOn: "01-12-2026" } };
    expect(Object.keys(assetProblems(auto, ctx).cover)).toEqual([]);
    expect(assetProblems({ ...asset, amcMode: "existing" }, ctx).cover.amc_existing).toBe("Choose the AMC to add this asset to.");
    expect(assetProblems({ ...asset, amcMode: "new" }, ctx).cover.amc_vendor).toBe("Choose the AMC vendor, or add one.");
  });
  it("maintenance: a chosen date can't be in the past; documents need titles", () => {
    const templates = new Map([["t1", { repeats: "monthly" as const }]]);
    const p = assetProblems({ ...asset, chosen: [{ templateId: "t1", mode: "custom", custom: "01-12-2026" }] }, { ...ctx, templates });
    expect(p.maintenance["due:t1"]).toBe("It can't be before today.");
    const u = assetProblems({ ...asset, uploads: [{ key: "k", path: "p", fileName: "a.pdf", title: " ", docType: "invoice" }] }, ctx);
    expect(u.documents["doc:k"]).toBe("Give it a title.");
  });
  it("the form schema reports at [step, field]; saveAsset's core only steps 1–3", () => {
    expect(path(assetFormSchema(ctx), { ...asset, roomId: "" })).toBe("where.room_id");
    expect(path(assetFormSchema(() => ctx), { ...asset, specs: {} })).toBe("specs.spec:capacity");
    expect(ok(assetCoreSchema(ctx), { basics: asset.basics, categoryId: "c1", subId: "s1", roomId: "r1", specs: asset.specs })).toBe(true);
    expect(msg(assetCoreSchema(ctx), { basics: asset.basics, categoryId: "c1", subId: "s1", roomId: "", specs: asset.specs })).toBe("Choose the room or area where the asset is.");
  });
  it("status: retiring needs a reason", () => {
    expect(ok(assetStatusSchema, { status: "under_maintenance", reason: "" })).toBe(true);
    expect(path(assetStatusSchema, { status: "retired", reason: "" })).toBe("reason");
  });
  it("specProblem: optional fields may be empty", () => {
    expect(specProblem(fields[1], "")).toBeNull();
    expect(specProblem(fields[0], "1,500")).toBeNull();
  });
});

describe("spares", () => {
  const spare = {
    name: "Compressor",
    categoryId: "c1",
    subId: "s1",
    manufacturer: "",
    model: "",
    partNo: "",
    serialNo: "",
    quantity: "4",
    minStock: "",
    unitCost: "12,500.50",
    buildingId: "",
    roomId: "",
    storageNote: "",
    handlingNote: "",
    vendorId: "",
    purchaseDate: "",
    warrantyTill: "",
    notes: "",
    specs: { capacity: "2" },
  };
  it("add / edit: name, sub-category, numbers, warranty after purchase, specs", () => {
    expect(ok(spareSchema(fields), spare)).toBe(true);
    expect(msg(spareSchema(fields), { ...spare, name: "" })).toBe("Enter the spare's name.");
    expect(msg(spareSchema(fields), { ...spare, subId: "" })).toBe("Choose a sub-category. It decides the specifications.");
    expect(path(spareSchema(fields), { ...spare, quantity: "2.5" })).toBe("quantity");
    expect(path(spareSchema(fields), { ...spare, unitCost: "abc" })).toBe("unitCost");
    expect(msg(spareSchema(fields), { ...spare, purchaseDate: "10-12-2026", warrantyTill: "01-12-2026" })).toBe("The warranty can't end before the purchase date.");
    expect(path(spareSchema(() => fields), { ...spare, specs: {} })).toBe("specs.capacity");
  });
  it("stock: received needs more than 0; a count may be 0", () => {
    expect(ok(stockSchema, { action: "received", quantity: "5", note: "" })).toBe(true);
    expect(msg(stockSchema, { action: "received", quantity: "0", note: "" })).toBe("Enter how many (more than 0).");
    expect(ok(stockSchema, { action: "adjusted", quantity: "0", note: "" })).toBe(true);
    expect(path(stockSchema, { action: "issued", quantity: "x", note: "" })).toBe("quantity");
  });
  it("deploy: name and room", () => {
    const d = { name: "AC", buildingId: "b", roomId: "r", serialNo: "", installationDate: "12-12-2026" };
    expect(ok(deploySchema, d)).toBe(true);
    expect(msg(deploySchema, { ...d, roomId: "" })).toBe("Choose the room or area where the asset goes.");
  });
});

describe("checklist templates", () => {
  const item = { key: "a1", text: "Clean the filter", instructions: null, response: "checkbox", unit: null, mandatory: true, photo_required: false };
  it("a title, how often, and items with wording", () => {
    expect(ok(templateSchema, { title: "AC monthly", description: "", repeats: "monthly", items: [item] })).toBe(true);
    expect(msg(templateSchema, { title: " ", description: "", repeats: "monthly", items: [item] })).toBe("Enter the template's title.");
    expect(msg(templateSchema, { title: "AC", description: "", repeats: "monthly", items: [] })).toBe("Add at least one checklist item.");
    expect(path(templateSchema, { title: "AC", description: "", repeats: "monthly", items: [{ ...item, text: "" }] })).toBe("items.0.text");
    expect(path(templateSchema, { title: "AC", description: "", repeats: "daily", items: [item] })).toBe("repeats");
  });
});
