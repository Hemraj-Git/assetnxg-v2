import { z } from "zod";
import {
  coverEnd,
  coverMonths,
  coverProblems,
  customDueProblem,
  dueFromInstallation,
  purchaseDateProblems,
  type CoverLength,
  type FirstDueMode,
} from "@/lib/asset-wizard";
import { ASSET_STATUSES } from "@/lib/assets";
import type { AssetField } from "@/lib/categories";
import { formatDate, parseDisplayDate } from "@/lib/dates";
import { DOC_TYPES, type DocumentType } from "@/lib/documents";
import type { RepeatInterval } from "@/lib/templates";

// The Add / edit asset wizard (canvas 1c), on React Hook Form. Its rules are
// worked out here, step by step and field by field, so the wizard shows
// them as they're typed and Continue stops at the first step with a
// problem; saveAsset checks the same core again (and the database last).

export type AssetStep = "what" | "where" | "specs" | "cover" | "maintenance" | "documents" | "review";
/** Problems of one step: field key → message. */
export type StepErrors = Record<string, string>;

/** A warranty or extended warranty as typed. */
export type Cover = { on: boolean; length: CoverLength; customCount: string; customUnit: "months" | "years"; startsOn: string; endsOn: string; vendorId: string; contractNo: string };
export const NO_COVER: Cover = { on: false, length: "1y", customCount: "", customUnit: "years", startsOn: "", endsOn: "", vendorId: "", contractNo: "" };

/** A checklist chosen for the asset, with how its first due date is set. */
export type Chosen = { templateId: string; mode: FirstDueMode; custom: string };

/** A document uploaded in the wizard (already in storage). */
export type AssetUpload = { key: string; path: string; fileName: string; title: string; docType: DocumentType };

export type AssetBasics = {
  name: string;
  slaPriority: string;
  manufacturer: string;
  model: string;
  serialNo: string;
  price: string;
  purchaseDate: string;
  installationDate: string;
  assignedTo: string;
  notes: string;
};

/** Everything the wizard holds, as typed. */
export type AssetFormValues = {
  basics: AssetBasics;
  categoryId: string;
  subId: string;
  purchasedFrom: string;
  campusId: string;
  buildingId: string;
  roomId: string;
  /** Specifications, by field key. */
  specs: Record<string, string>;
  photoPath: string;
  warranty: Cover;
  extended: Cover;
  amcMode: "none" | "existing" | "new";
  amcExisting: string;
  amc: { kind: "amc" | "camc"; vendorId: string; contractNo: string; startsOn: string; endsOn: string; cost: string };
  /** Null until the Maintenance step first shows (then the usual ones are ticked). */
  chosen: Chosen[] | null;
  libraryIds: string[];
  uploads: AssetUpload[];
};

/** What the rules need besides the values. */
export type AssetRuleContext = {
  /** Today, ISO, in the client's time zone. */
  todayIso: string;
  /** Editing an asset whose installation date is set (and locked). */
  installationLocked: boolean;
  /** That locked date, ISO. */
  lockedInstallationIso?: string | null;
  /** The chosen sub-category's fields. */
  specFields: readonly AssetField[];
  /** How often each checklist repeats, by id. */
  templates?: ReadonlyMap<string, { repeats: RepeatInterval }>;
};

const PRICE = /^\d{1,12}(\.\d{1,2})?$/;

/** Cover dates as they will be saved: with a known start day the end follows
 *  the chosen length; otherwise both are typed. DD-MM-YYYY. */
export function coverDates(c: Cover, auto: boolean): { startsOn: string; endsOn: string } {
  if (!auto) return { startsOn: c.startsOn, endsOn: c.endsOn };
  const start = parseDisplayDate(c.startsOn);
  const months = coverMonths(c.length, c.customCount, c.customUnit);
  return { startsOn: c.startsOn, endsOn: start && months ? formatDate(coverEnd(start, months)) : "" };
}

/** The installation date the rules count from (ISO), typed or locked. */
export function installationIsoOf(v: Pick<AssetFormValues, "basics">, ctx: Pick<AssetRuleContext, "installationLocked" | "lockedInstallationIso">): string | null {
  return ctx.installationLocked ? (ctx.lockedInstallationIso ?? null) : parseDisplayDate(v.basics.installationDate);
}

/** Steps 1–3 (what, where, specifications): also what saveAsset checks. */
export function coreProblems(
  v: Pick<AssetFormValues, "basics" | "categoryId" | "subId" | "roomId" | "specs">,
  ctx: AssetRuleContext,
): Pick<Record<AssetStep, StepErrors>, "what" | "where" | "specs"> {
  const b = v.basics;
  const what: StepErrors = {};
  if (!b.name.trim()) what.name = "Enter the asset's name.";
  else if (b.name.trim().length > 120) what.name = "Keep the name under 120 characters.";
  if (!v.categoryId) what.category_id = "Choose a category.";
  else if (!v.subId) what.sub_category_id = "Choose a sub-category. It decides the specifications.";
  if (b.price.trim() && !PRICE.test(b.price.replace(/,/g, "").trim())) what.price = "Enter the price as a number, without the currency sign.";
  Object.assign(what, purchaseDateProblems(b.purchaseDate, ctx.installationLocked ? "" : b.installationDate, ctx.todayIso));
  if (b.manufacturer.trim().length > 80) what.manufacturer = "Keep the manufacturer under 80 characters.";
  if (b.model.trim().length > 80) what.model = "Keep the model under 80 characters.";
  if (b.serialNo.trim().length > 80) what.serial_no = "Keep the serial number under 80 characters.";
  if (b.notes.trim().length > 1000) what.notes = "Keep the note under 1,000 characters.";

  const where: StepErrors = {};
  if (!v.roomId) where.room_id = "Choose the room or area where the asset is.";

  const specs: StepErrors = {};
  for (const f of ctx.specFields) {
    const p = specProblem(f, v.specs[f.key]);
    if (p) specs[`spec:${f.key}`] = p;
  }
  return { what, where, specs };
}

/** A specification as typed: required ones filled, numbers and dates real. */
export function specProblem(f: AssetField, typed: string | undefined): string | null {
  const value = (typed ?? "").trim();
  if (!value) return f.required ? "Fill this in." : null;
  if (f.type === "number" && !/^-?\d+(\.\d+)?$/.test(value.replace(/,/g, ""))) return "Enter a number.";
  if (f.type === "date" && !parseDisplayDate(value)) return "Enter the date as DD-MM-YYYY.";
  if (value.length > 200) return "Keep it under 200 characters.";
  return null;
}

/** Every step's problems (a new asset's cover, checklists and documents too). */
export function assetProblems(v: AssetFormValues, ctx: AssetRuleContext): Record<AssetStep, StepErrors> {
  const core = coreProblems(v, ctx);
  const purchaseIso = parseDisplayDate(v.basics.purchaseDate);

  const cover: StepErrors = {};
  const warrantyAuto = Boolean(purchaseIso);
  const w = coverDates(v.warranty, warrantyAuto);
  const warrantyEndIso = v.warranty.on ? parseDisplayDate(w.endsOn) : null;
  if (v.warranty.on) {
    if (warrantyAuto && coverMonths(v.warranty.length, v.warranty.customCount, v.warranty.customUnit) === null) cover.w_count = "Enter a whole number, up to 50 years.";
    const p = coverProblems(w.startsOn, w.endsOn);
    if (p.startsOn) cover.w_starts = p.startsOn;
    if (p.endsOn && !(warrantyAuto && (cover.w_count || p.startsOn))) cover.w_ends = p.endsOn;
  }
  if (v.extended.on) {
    const extendedAuto = Boolean(warrantyEndIso);
    const x = coverDates(v.extended, extendedAuto);
    if (extendedAuto && coverMonths(v.extended.length, v.extended.customCount, v.extended.customUnit) === null) cover.x_count = "Enter a whole number, up to 50 years.";
    const p = coverProblems(x.startsOn, x.endsOn, warrantyEndIso);
    if (p.startsOn) cover.x_starts = p.startsOn;
    if (p.endsOn && !(extendedAuto && (cover.x_count || p.startsOn))) cover.x_ends = p.endsOn;
  }
  if (v.amcMode === "existing" && !v.amcExisting) cover.amc_existing = "Choose the AMC to add this asset to.";
  if (v.amcMode === "new") {
    if (!v.amc.vendorId) cover.amc_vendor = "Choose the AMC vendor, or add one.";
    const p = coverProblems(v.amc.startsOn, v.amc.endsOn);
    if (p.startsOn) cover.amc_starts = p.startsOn;
    if (p.endsOn) cover.amc_ends = p.endsOn;
    if (v.amc.cost.trim() && !PRICE.test(v.amc.cost.replace(/,/g, "").trim())) cover.amc_cost = "Enter the cost as a number, without the currency sign.";
    if (v.amc.contractNo.trim().length > 60) cover.amc_no = "Keep the AMC number under 60 characters.";
  }

  const maintenance: StepErrors = {};
  const installationIso = installationIsoOf(v, ctx);
  for (const c of v.chosen ?? []) {
    const t = ctx.templates?.get(c.templateId);
    if (!t) continue;
    const k = `due:${c.templateId}`;
    if (c.mode === "custom") {
      const p = customDueProblem(c.custom, ctx.todayIso);
      if (p) maintenance[k] = p;
    } else if (c.mode === "installation" && !dueFromInstallation(installationIso, t.repeats, ctx.todayIso)) {
      maintenance[k] = installationIso ? "No date in the installation's cycle within 2 years. Choose another." : "Enter the installation date in step 1, or choose another.";
    }
  }

  const documents: StepErrors = {};
  for (const u of v.uploads) {
    if (!u.title.trim()) documents[`doc:${u.key}`] = "Give it a title.";
    else if (u.title.trim().length > 120) documents[`doc:${u.key}`] = "Keep the title under 120 characters.";
  }

  return { ...core, cover, maintenance, documents, review: {} };
}

const coverShape = z.object({
  on: z.boolean(),
  length: z.enum(["6m", "1y", "2y", "3y", "custom"]),
  customCount: z.string(),
  customUnit: z.enum(["months", "years"]),
  startsOn: z.string(),
  endsOn: z.string(),
  vendorId: z.string(),
  contractNo: z.string(),
});

const basicsShape = z.object({
  name: z.string(),
  slaPriority: z.string(),
  manufacturer: z.string(),
  model: z.string(),
  serialNo: z.string(),
  price: z.string(),
  purchaseDate: z.string(),
  installationDate: z.string(),
  assignedTo: z.string(),
  notes: z.string(),
});

const coreShape = z.object({
  basics: basicsShape,
  categoryId: z.string(),
  subId: z.string(),
  roomId: z.string(),
  specs: z.record(z.string(), z.string()),
});

/** Problems as Zod issues at [step, field key]: one place for the rules. */
function addProblems(ctx: z.RefinementCtx, problems: Partial<Record<AssetStep, StepErrors>>) {
  for (const [step, errors] of Object.entries(problems)) {
    for (const [key, message] of Object.entries(errors ?? {})) ctx.addIssue({ code: "custom", path: [step, key], message });
  }
}

/** The whole wizard (React Hook Form's resolver). The context can be a
 *  getter, read when the form is checked (the lists grow as it's filled). */
export const assetFormSchema = (ctx: AssetRuleContext | (() => AssetRuleContext)) =>
  coreShape
    .extend({
      purchasedFrom: z.string(),
      campusId: z.string(),
      buildingId: z.string(),
      photoPath: z.string(),
      warranty: coverShape,
      extended: coverShape,
      amcMode: z.enum(["none", "existing", "new"]),
      amcExisting: z.string(),
      amc: z.object({ kind: z.enum(["amc", "camc"]), vendorId: z.string(), contractNo: z.string(), startsOn: z.string(), endsOn: z.string(), cost: z.string() }),
      chosen: z.array(z.object({ templateId: z.string(), mode: z.enum(["installation", "today", "custom"]), custom: z.string() })).nullable(),
      libraryIds: z.array(z.string()),
      uploads: z.array(z.object({ key: z.string(), path: z.string(), fileName: z.string(), title: z.string(), docType: z.enum(DOC_TYPES) })),
    })
    .superRefine((v, c) => addProblems(c, assetProblems(v, typeof ctx === "function" ? ctx() : ctx)));

/** What saveAsset checks before the database (steps 1–3). */
export const assetCoreSchema = (ctx: AssetRuleContext) => coreShape.superRefine((v, c) => addProblems(c, coreProblems(v, ctx)));
export type AssetCoreValues = z.infer<typeof coreShape>;

/** Change one or many assets' status; retiring needs the reason. */
export const assetStatusSchema = z
  .object({
    status: z.enum(ASSET_STATUSES, { error: "Choose a status from the list." }),
    reason: z.string().refine((v) => v.trim().length <= 200, "Keep the reason under 200 characters."),
  })
  .superRefine((v, c) => {
    if (v.status === "retired" && !v.reason.trim()) c.addIssue({ code: "custom", path: ["reason"], message: "Say why the asset is being retired." });
  });
export type AssetStatusValues = z.infer<typeof assetStatusSchema>;
