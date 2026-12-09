"use client";

import Link from "next/link";
import { useActionState, useMemo, useRef, useState, useTransition, type FormEvent, type ReactNode } from "react";
import { Check, CircleAlert, FileText, ImagePlus, Library, Plus, Search, Trash2, Upload, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DateField } from "@/components/ui/date-field";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { SelectField, TextField, inputClass } from "@/components/ui/field";
import { CategoryDialog, SubCategoryDialog, type TemplateChoice } from "@/components/categories/taxonomy-dialogs";
import { linkTemplateToSubCategory, saveCategory, saveSubCategory } from "@/app/admin/categories/actions";
import { uploadFile } from "@/app/admin/documents/upload-file";
import { RoomDialog } from "@/app/admin/locations/rooms/room-dialog";
import { TemplateEditor } from "@/app/admin/templates/template-editor";
import { VendorDialog } from "@/app/admin/vendors/vendors-view";
import { NO_EXTRAS, type AssetExtras } from "@/lib/asset-extras";
import {
  COVER_LENGTHS,
  coverEnd,
  coverMonths,
  coverProblems,
  customDueProblem,
  dueFromInstallation,
  firstDueFor,
  purchaseDateProblems,
  type CoverLength,
  type FirstDueMode,
} from "@/lib/asset-wizard";
import { specInputValue } from "@/lib/assets";
import { PRIORITY_LABEL, SLA_PRIORITIES } from "@/lib/categories";
import { KIND_LABEL } from "@/lib/contracts";
import { addDays, formatDate, parseDisplayDate } from "@/lib/dates";
import { DOC_TYPES, DOC_TYPE_LABEL, type DocumentType } from "@/lib/documents";
import { initialActionState, type ActionState } from "@/lib/form-actions";
import type { AppModule } from "@/lib/modules";
import { currencySymbol } from "@/lib/money";
import { REPEAT_LABEL } from "@/lib/templates";
import { canStartFrom } from "@/lib/work-orders";
import { cn } from "cn";
import { saveAsset } from "./actions";
import type { AssetRecord, AssetRefs, SubCategoryRef, WizardOptions } from "./data";
import { uploadAssetPhoto } from "./upload-photo";

// Canvas 1c · Add / edit asset: a vertical stepper. Every field stays in one
// form, so one save sends it all; the database checks everything again. A
// new asset also gets its photo, warranty and AMC, PM and inspection
// schedules, and documents (owner, 21-11-2026). A missing vendor, category,
// sub-category, room or checklist is added in a modal without leaving the
// wizard (10-12-2026).
//
// Owner, 10-12-2026: everything typed stays when going Back and forth; each
// field shows its problem as it's typed; Continue stops at a step with a
// problem. The fields are all controlled (React resets an uncontrolled form
// after an action), and the save runs from onSubmit, not the form's action.

type StepKey = "what" | "where" | "specs" | "cover" | "maintenance" | "documents" | "review";
const STEP_INFO: Record<StepKey, { title: string; hint: string }> = {
  what: { title: "What it is", hint: "Name, photo, make, purchase" },
  where: { title: "Where it is", hint: "Campus › building › room" },
  specs: { title: "Specifications", hint: "Fields from the sub-category" },
  cover: { title: "Warranty & AMC", hint: "Cover and who services it" },
  maintenance: { title: "Maintenance", hint: "PM and inspection checklists" },
  documents: { title: "Documents", hint: "Invoice, manual, warranty card" },
  review: { title: "Review", hint: "Check and save" },
};

type Vendor = { id: string; code: string; name: string };
type Template = WizardOptions["templates"][number];
type Upload = AssetExtras["documents"]["uploads"][number] & { key: string };
type VendorTarget = "purchase" | "warranty" | "extended" | "amc";
type Errors = Record<string, string>;

/** A warranty or extended warranty as typed. */
type Cover = { on: boolean; length: CoverLength; customCount: string; customUnit: "months" | "years"; startsOn: string; endsOn: string; vendorId: string; contractNo: string };
const NO_COVER: Cover = { on: false, length: "1y", customCount: "", customUnit: "years", startsOn: "", endsOn: "", vendorId: "", contractNo: "" };

/** A checklist chosen for the asset, with how its first due date is set. */
type Chosen = { templateId: string; mode: FirstDueMode; custom: string };

/** Starting values for a new asset (equipment received on a purchase
 *  order: name, price, purchase date, vendor, a note). */
export type AssetPrefill = Partial<Pick<AssetRecord, "name" | "model" | "price" | "purchaseDate" | "purchasedFromId" | "notes">>;

const PRICE = /^\d{1,12}(\.\d{1,2})?$/;

/** Cover dates as they will be saved: with a known start day the end follows
 *  the chosen length; otherwise both are typed. DD-MM-YYYY. */
function coverDates(c: Cover, auto: boolean): { startsOn: string; endsOn: string } {
  if (!auto) return { startsOn: c.startsOn, endsOn: c.endsOn };
  const start = parseDisplayDate(c.startsOn);
  const months = coverMonths(c.length, c.customCount, c.customUnit);
  return { startsOn: c.startsOn, endsOn: start && months ? formatDate(coverEnd(start, months)) : "" };
}

export function AssetForm({
  refs,
  asset,
  prefill,
  receiptLine,
  options,
  photoUrl,
  modules,
  today,
  timeZone,
}: {
  refs: AssetRefs;
  asset: AssetRecord | null;
  prefill?: AssetPrefill;
  /** The goods-receipt line it is registered from (linked on create). */
  receiptLine?: string;
  /** Checklists, AMCs, the document library and room choices (new assets). */
  options?: WizardOptions;
  /** The current photo (edit), a short signed link. */
  photoUrl?: string | null;
  modules: readonly AppModule[];
  /** Today, DD-MM-YYYY, in the client's time zone. */
  today: string;
  timeZone: string;
}) {
  const todayIso = parseDisplayDate(today) ?? "";
  // The file choosers are opened from a button (a focused hidden input made
  // the whole screen jump when the file window opened).
  const photoInput = useRef<HTMLInputElement>(null);
  const docsInput = useRef<HTMLInputElement>(null);
  const seed: Partial<AssetRecord> | null = asset ?? prefill ?? null;
  const steps: StepKey[] = asset ? ["what", "where", "specs", "review"] : ["what", "where", "specs", "cover", "maintenance", "documents", "review"];
  const [step, setStep] = useState(0);
  const key = steps[step];
  // Steps where Continue was pressed (all their problems show), and fields
  // already typed in (their problem shows as it's typed).
  const [tried, setTried] = useState<ReadonlySet<StepKey>>(new Set());
  const [touched, setTouched] = useState<ReadonlySet<string>>(new Set());
  const touch = (k: string) => setTouched((s) => (s.has(k) ? s : new Set(s).add(k)));

  // Lists that grow when something is added from the wizard.
  const [categories, setCategories] = useState(refs.categories);
  const [subCategories, setSubCategories] = useState<SubCategoryRef[]>(refs.subCategories);
  const [rooms, setRooms] = useState(refs.rooms);
  const [vendors, setVendors] = useState<Vendor[]>(refs.vendors);
  const [templates, setTemplates] = useState<Template[]>(options?.templates ?? []);

  const startSub = asset ? refs.subCategories.find((s) => s.id === asset.subCategoryId) : undefined;
  const startRoom = asset ? refs.rooms.find((r) => r.id === asset.roomId) : undefined;
  const startBuilding = startRoom ? refs.buildings.find((b) => b.id === startRoom.buildingId) : undefined;

  // What it is.
  const [basics, setBasics] = useState({
    name: seed?.name ?? "",
    slaPriority: seed?.slaPriority ?? "",
    manufacturer: seed?.manufacturer ?? "",
    model: seed?.model ?? "",
    serialNo: seed?.serialNo ?? "",
    price: seed?.price != null ? String(seed.price) : "",
    purchaseDate: formatDate(seed?.purchaseDate) || "",
    installationDate: "",
    assignedTo: seed?.assignedTo ?? "",
    notes: seed?.notes ?? "",
  });
  const setBasic = (k: keyof typeof basics, v: string) => {
    setBasics((b) => ({ ...b, [k]: v }));
    touch(k);
  };
  const [categoryId, setCategoryId] = useState(startSub?.categoryId ?? "");
  const [subId, setSubId] = useState(startSub?.id ?? "");
  const [purchasedFrom, setPurchasedFrom] = useState(seed?.purchasedFromId ?? "");

  // Where it is.
  const [campusId, setCampusId] = useState(startBuilding?.campusId ?? (refs.campuses.length === 1 ? refs.campuses[0].id : ""));
  const [buildingId, setBuildingId] = useState(startBuilding?.id ?? "");
  const [roomId, setRoomId] = useState(asset?.roomId ?? "");

  // Specifications, by field key.
  const [specs, setSpecs] = useState<Record<string, string>>(() =>
    Object.fromEntries((startSub?.fields ?? []).map((f) => [f.key, asset ? specInputValue(f, asset.specValues[f.key]) : ""])),
  );

  // Photo: uploaded straight to storage; the form sends its path.
  const [photo, setPhoto] = useState<{ path: string; url: string | null }>({ path: asset?.photoPath ?? "", url: photoUrl ?? null });
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);

  // Warranty, extended warranty and AMC.
  const [warranty, setWarranty] = useState<Cover>(NO_COVER);
  const [extended, setExtended] = useState<Cover>(NO_COVER);
  const [amcMode, setAmcMode] = useState<"none" | "existing" | "new">("none");
  const [amcExisting, setAmcExisting] = useState("");
  const [amc, setAmc] = useState({ kind: "amc" as "amc" | "camc", vendorId: "", contractNo: "", startsOn: "", endsOn: "", cost: "" });

  // Checklists: the sub-category's are ticked when the step is first shown.
  const [chosen, setChosen] = useState<Chosen[] | null>(null);
  const [linking, setLinking] = useState<string | null>(null);
  const [linkError, setLinkError] = useState<string | null>(null);

  // Documents.
  const [libraryIds, setLibraryIds] = useState<string[]>([]);
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [uploading, setUploading] = useState<string | null>(null);
  const [docError, setDocError] = useState<string | null>(null);

  // Modals.
  const [vendorFor, setVendorFor] = useState<VendorTarget | null>(null);
  const [templateKind, setTemplateKind] = useState<"pm" | "inspection" | null>(null);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [adding, setAdding] = useState<"category" | "sub" | "room" | null>(null);

  const subs = subCategories.filter((s) => s.categoryId === categoryId);
  const sub = subCategories.find((s) => s.id === subId);
  const category = categories.find((c) => c.id === categoryId);
  const buildings = refs.buildings.filter((b) => b.campusId === campusId);
  const roomsHere = rooms.filter((r) => r.buildingId === buildingId);
  const installationLocked = Boolean(asset?.installationDate);
  const pmOn = modules.includes("maintenance");
  const inspOn = modules.includes("inspections");
  const kinds = [...(pmOn ? (["pm"] as const) : []), ...(inspOn ? (["inspection"] as const) : [])];
  const picks = chosen ?? [];

  const purchaseIso = parseDisplayDate(basics.purchaseDate);
  const installationIso = installationLocked ? (asset?.installationDate ?? null) : parseDisplayDate(basics.installationDate);

  // Cover: the warranty's end follows its length when the purchase date is
  // known; the extended warranty's, when it starts after the warranty.
  const warrantyAuto = Boolean(purchaseIso);
  const w = coverDates(warranty, warrantyAuto);
  const warrantyEndIso = warranty.on ? parseDisplayDate(w.endsOn) : null;
  const extendedAuto = Boolean(warrantyEndIso);
  const x = coverDates(extended, extendedAuto);

  const templateById = useMemo(() => new Map(templates.map((t) => [t.id, t])), [templates]);
  const dueOf = (c: Chosen): string | null => {
    const t = templateById.get(c.templateId);
    return t ? firstDueFor(c.mode, { installationIso, repeats: t.repeats, today: todayIso, custom: c.custom }) : null;
  };

  // ───────────── Problems, by step and field ─────────────

  const problems: Record<StepKey, Errors> = (() => {
    const what: Errors = {};
    if (!basics.name.trim()) what.name = "Enter the asset's name.";
    if (!categoryId) what.category_id = "Choose a category.";
    else if (!subId) what.sub_category_id = "Choose a sub-category. It decides the specifications.";
    if (basics.price.trim() && !PRICE.test(basics.price.replace(/,/g, "").trim())) what.price = "Enter the price as a number, without the ₹ sign.";
    Object.assign(what, purchaseDateProblems(basics.purchaseDate, installationLocked ? "" : basics.installationDate, todayIso));
    if (photoBusy) what.photo = "Wait for the photo to finish uploading.";

    const where: Errors = {};
    if (!roomId) where.room_id = "Choose the room or area where the asset is.";

    const spec: Errors = {};
    for (const f of sub?.fields ?? []) {
      const v = (specs[f.key] ?? "").trim();
      const k = `spec:${f.key}`;
      if (!v) {
        if (f.required) spec[k] = "Fill this in.";
      } else if (f.type === "number" && !/^-?\d+(\.\d+)?$/.test(v.replace(/,/g, ""))) spec[k] = "Enter a number.";
      else if (f.type === "date" && !parseDisplayDate(v)) spec[k] = "Enter the date as DD-MM-YYYY.";
    }

    const cover: Errors = {};
    if (warranty.on) {
      if (warrantyAuto && coverMonths(warranty.length, warranty.customCount, warranty.customUnit) === null) cover.w_count = "Enter a whole number, up to 50 years.";
      const p = coverProblems(w.startsOn, w.endsOn);
      if (p.startsOn) cover.w_starts = p.startsOn;
      if (p.endsOn && !(warrantyAuto && (cover.w_count || p.startsOn))) cover.w_ends = p.endsOn;
    }
    if (extended.on) {
      if (extendedAuto && coverMonths(extended.length, extended.customCount, extended.customUnit) === null) cover.x_count = "Enter a whole number, up to 50 years.";
      const p = coverProblems(x.startsOn, x.endsOn, warrantyEndIso);
      if (p.startsOn) cover.x_starts = p.startsOn;
      if (p.endsOn && !(extendedAuto && (cover.x_count || p.startsOn))) cover.x_ends = p.endsOn;
    }
    if (amcMode === "existing" && !amcExisting) cover.amc_existing = "Choose the AMC to add this asset to.";
    if (amcMode === "new") {
      if (!amc.vendorId) cover.amc_vendor = "Choose the AMC vendor, or add one.";
      const p = coverProblems(amc.startsOn, amc.endsOn);
      if (p.startsOn) cover.amc_starts = p.startsOn;
      if (p.endsOn) cover.amc_ends = p.endsOn;
      if (amc.cost.trim() && !PRICE.test(amc.cost.replace(/,/g, "").trim())) cover.amc_cost = "Enter the cost as a number, without the ₹ sign.";
    }

    const maintenance: Errors = {};
    for (const c of picks) {
      const t = templateById.get(c.templateId);
      if (!t) continue;
      const k = `due:${c.templateId}`;
      if (c.mode === "custom") {
        const p = customDueProblem(c.custom, todayIso);
        if (p) maintenance[k] = p;
      } else if (c.mode === "installation" && !dueFromInstallation(installationIso, t.repeats, todayIso)) {
        maintenance[k] = installationIso ? "No date in the installation's cycle within 2 years. Choose another." : "Enter the installation date in step 1, or choose another.";
      }
    }
    if (linking) maintenance.linking = "Wait for the checklist to be added.";

    const documents: Errors = {};
    if (uploading) documents.uploading = "Wait for the document to finish uploading.";
    for (const u of uploads) if (!u.title.trim()) documents[`doc:${u.key}`] = "Give it a title.";

    return { what, where, specs: spec, cover, maintenance, documents, review: {} };
  })();

  /** A field's problem, once it's been typed in or Continue was pressed. */
  const err = (s: StepKey, k: string) => ((tried.has(s) || touched.has(k)) && problems[s][k]) || undefined;
  const stepHasProblems = (s: StepKey) => Object.keys(problems[s]).length > 0;

  // ───────────── Moving between steps ─────────────

  function firstTicks(): Chosen[] {
    return (sub?.templateIds ?? [])
      .map((id) => templateById.get(id))
      .filter((t): t is Template => Boolean(t && kinds.includes(t.kind)))
      .map((t) => ({ templateId: t.id, mode: dueFromInstallation(installationIso, t.repeats, todayIso) ? "installation" : "today", custom: "" }));
  }

  function go(next: number) {
    if (next > step) {
      // Every step on the way must be fine; stop at the first that isn't.
      for (let i = step; i < next; i++) {
        if (stepHasProblems(steps[i])) {
          setTried((t) => new Set(t).add(steps[i]));
          setStep(i);
          return;
        }
      }
    }
    const target = steps[next];
    if (target === "cover" && warranty.startsOn === "" && purchaseIso) setWarranty((c) => ({ ...c, startsOn: formatDate(purchaseIso) }));
    if (target === "maintenance" && chosen === null) setChosen(firstTicks());
    setStep(next);
  }

  const [state, dispatch, pending] = useActionState(
    async (prev: ActionState, formData: FormData) => saveAsset(asset?.id ?? null, prev, formData),
    initialActionState,
  );
  const [, startSave] = useTransition();

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    // Enter in a field moves on, until the last step.
    if (!asset && key !== "review") return go(step + 1);
    for (let i = 0; i < steps.length; i++) {
      if (stepHasProblems(steps[i])) {
        setTried((t) => new Set(t).add(steps[i]));
        setStep(i);
        return;
      }
    }
    const formData = new FormData(e.currentTarget);
    startSave(() => dispatch(formData));
  }

  // ───────────── What the save sends ─────────────

  const extras: AssetExtras = asset
    ? NO_EXTRAS
    : {
        warranty: warranty.on ? { vendorId: warranty.vendorId || null, contractNo: warranty.contractNo, startsOn: w.startsOn, endsOn: w.endsOn } : null,
        extended: extended.on ? { vendorId: extended.vendorId || null, contractNo: extended.contractNo, startsOn: x.startsOn, endsOn: x.endsOn } : null,
        amc: amcMode === "existing" ? { mode: "existing", contractId: amcExisting } : amcMode === "new" ? { mode: "new", ...amc, visits: "" } : null,
        schedules: picks.flatMap((c) => {
          const due = dueOf(c);
          return due ? [{ templateId: c.templateId, firstDue: formatDate(due) }] : [];
        }),
        documents: { libraryIds, uploads: uploads.map((u) => ({ path: u.path, fileName: u.fileName, title: u.title, docType: u.docType })) },
      };

  // ───────────── Uploads ─────────────

  async function choosePhoto(file: File | undefined) {
    if (!file) return;
    setPhotoError(null);
    setPhotoBusy(true);
    const r = await uploadAssetPhoto(file);
    setPhotoBusy(false);
    if (r.error !== null) return setPhotoError(r.error);
    setPhoto({ path: r.path, url: URL.createObjectURL(file) });
  }

  async function chooseDocuments(files: File[]) {
    if (!files.length) return;
    setDocError(null);
    for (const file of files) {
      setUploading(file.name);
      const r = await uploadFile(file);
      if (r.error !== null) {
        setDocError(`${file.name}: ${r.error}`);
        continue;
      }
      const path = r.path;
      const title = file.name.replace(/\.[^.]+$/, "").slice(0, 120) || "Document";
      setUploads((list) => [...list, { key: path, path, fileName: file.name.slice(0, 200), title, docType: guessType(file.name) }]);
    }
    setUploading(null);
  }

  // ───────────── Checklists ─────────────

  /** Tick a checklist, adding it to the sub-category's usual ones (owner,
   *  10-12-2026: a checklist chosen or made here is linked to it). */
  async function addChecklist(t: Template) {
    setChosen((list) => [
      ...(list ?? []).filter((c) => c.templateId !== t.id),
      { templateId: t.id, mode: dueFromInstallation(installationIso, t.repeats, todayIso) ? "installation" : "today", custom: "" },
    ]);
    if (!sub || sub.templateIds.includes(t.id)) return;
    setLinking(t.id);
    setLinkError(null);
    const r = await linkTemplateToSubCategory(sub.id, t.id);
    setLinking(null);
    if (r.error) return setLinkError(`${t.title} is ticked for this asset, but it couldn't be added to ${sub.name}: ${r.error}`);
    setSubCategories((list) => list.map((s) => (s.id === sub.id ? { ...s, templateIds: [...s.templateIds, t.id] } : s)));
  }

  const setPick = (id: string, change: Partial<Chosen>) => {
    setChosen((list) => (list ?? []).map((c) => (c.templateId === id ? { ...c, ...change } : c)));
    touch(`due:${id}`);
  };

  const vendorOptions = (none: string) => [{ value: "", label: none }, ...vendors.map((v) => ({ value: v.id, label: `${v.name} · ${v.code}` }))];
  const addVendorButton = (target: VendorTarget) => (
    <AddButton onClick={() => setVendorFor(target)}>Add a vendor</AddButton>
  );
  const vendorName = (id: string) => vendors.find((v) => v.id === id)?.name;
  const serverError = state.error;
  const showStepNote = tried.has(key) && stepHasProblems(key);

  return (
    <form onSubmit={submit} noValidate className="grid gap-6 lg:grid-cols-[220px_minmax(0,720px)]">
      <ol aria-label="Steps" className="flex gap-2 overflow-x-auto lg:flex-col lg:gap-1">
        {steps.map((s, i) => {
          const done = i < step;
          const current = i === step;
          return (
            <li key={s} className="flex-none">
              <button
                type="button"
                aria-current={current ? "step" : undefined}
                onClick={() => go(i)}
                className={cn("flex w-full items-start gap-2.5 rounded-sm px-2.5 py-2 text-left", current ? "bg-primary-weak" : "hover:bg-sunken")}
              >
                <span
                  aria-hidden
                  className={cn(
                    "mt-px flex size-6 flex-none items-center justify-center rounded-full border text-xs font-semibold",
                    done ? "border-primary bg-primary text-on-primary" : current ? "border-primary text-primary-ink" : "border-border-strong text-text-3",
                  )}
                >
                  {done ? <Check className="size-3.5" /> : i + 1}
                </span>
                <span className="flex flex-col">
                  <span className="text-[13.5px] font-medium">{STEP_INFO[s].title}</span>
                  <span className="text-xs text-text-3 max-lg:hidden">{STEP_INFO[s].hint}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>

      <div className="flex min-w-0 flex-col gap-5">
        {receiptLine && !asset && <input type="hidden" name="receipt_line" value={receiptLine} />}
        <input type="hidden" name="photo_path" value={photo.path} />
        {!asset && <input type="hidden" name="extras" value={JSON.stringify(extras)} />}
        <input type="hidden" name="purchased_from_id" value={purchasedFrom} />
        {(showStepNote || serverError) && (
          <div role="alert" className="flex gap-2 rounded-sm border border-danger/40 bg-danger-tint px-3 py-2 text-small text-danger-ink">
            <CircleAlert aria-hidden className="mt-0.5 size-4 flex-none" />
            <span>{showStepNote ? "Fix the marked fields to continue." : serverError}</span>
          </div>
        )}

        {/* What it is */}
        <section hidden={key !== "what"} className="flex flex-col gap-5">
          <Group title="What it is">
            <TextField
              label="Asset name"
              name="name"
              required
              maxLength={120}
              value={basics.name}
              onChange={(e) => setBasic("name", e.target.value)}
              error={err("what", "name")}
              placeholder="e.g. Split AC 1.5 Ton"
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-1">
                <SelectField
                  label="Category"
                  name="category_id"
                  value={categoryId}
                  error={err("what", "category_id")}
                  onChange={(e) => {
                    setCategoryId(e.target.value);
                    setSubId("");
                    setChosen(null);
                    touch("category_id");
                  }}
                  options={[{ value: "", label: "Choose…" }, ...categories.map((c) => ({ value: c.id, label: c.name }))]}
                />
                <AddButton onClick={() => setAdding("category")}>Add a category</AddButton>
              </div>
              <div className="flex flex-col gap-1">
                <SelectField
                  label="Sub-category"
                  name="sub_category_id"
                  value={subId}
                  error={err("what", "sub_category_id")}
                  onChange={(e) => {
                    setSubId(e.target.value);
                    setChosen(null);
                    touch("sub_category_id");
                  }}
                  disabled={!categoryId}
                  options={[{ value: "", label: categoryId ? "Choose…" : "Choose a category first" }, ...subs.map((s) => ({ value: s.id, label: s.name }))]}
                  help="It decides the specifications and the checklists."
                />
                {categoryId && <AddButton onClick={() => setAdding("sub")}>Add a sub-category</AddButton>}
              </div>
            </div>
            <SelectField
              label="SLA priority"
              name="sla_priority"
              value={basics.slaPriority}
              onChange={(e) => setBasic("slaPriority", e.target.value)}
              options={[
                { value: "", label: sub?.slaPriority ? `Same as the sub-category (${PRIORITY_LABEL[sub.slaPriority]})` : "Same as the sub-category (none: requester chooses)" },
                ...SLA_PRIORITIES.map((p) => ({ value: p, label: PRIORITY_LABEL[p] })),
              ]}
              help="Requests about this asset use this priority."
              className="sm:max-w-[360px]"
            />
          </Group>

          <Group title="Photo">
            <div className="flex flex-wrap items-center gap-4">
              <div className="flex size-28 flex-none items-center justify-center overflow-hidden rounded-md border border-border bg-sunken">
                {photo.url ? (
                  // eslint-disable-next-line @next/next/no-img-element -- a private, short-lived signed link or a local preview
                  <img src={photo.url} alt="The asset's photo" className="size-full object-cover" />
                ) : (
                  <ImagePlus aria-hidden className="size-8 text-text-3" />
                )}
              </div>
              <div className="flex flex-col gap-2">
                <Button type="button" variant="secondary" size="sm" className="self-start" disabled={photoBusy} onClick={() => photoInput.current?.click()}>
                  <Upload aria-hidden /> {photoBusy ? "Uploading…" : photo.path ? "Replace photo" : "Add a photo"}
                </Button>
                <input
                  ref={photoInput}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  tabIndex={-1}
                  aria-hidden
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    void choosePhoto(file);
                  }}
                />
                {photo.path && !photoBusy && (
                  <Button type="button" variant="ghost" size="sm" className="self-start" onClick={() => setPhoto({ path: "", url: null })}>
                    <X aria-hidden /> Remove photo
                  </Button>
                )}
                <p className="text-xs text-text-3">One main photo: JPEG, PNG or WebP, up to 10 MB. Other pictures (nameplate, invoice) go in Documents.</p>
                {(photoError || (tried.has("what") && problems.what.photo)) && (
                  <p className="text-xs font-medium text-danger">{photoError ?? problems.what.photo}</p>
                )}
              </div>
            </div>
          </Group>

          <Group title="Make and model">
            <div className="grid gap-4 sm:grid-cols-3">
              <TextField label="Manufacturer" name="manufacturer" optional maxLength={80} value={basics.manufacturer} onChange={(e) => setBasic("manufacturer", e.target.value)} />
              <TextField label="Model" name="model" optional maxLength={80} value={basics.model} onChange={(e) => setBasic("model", e.target.value)} />
              <TextField label="Serial number" name="serial_no" optional maxLength={80} value={basics.serialNo} onChange={(e) => setBasic("serialNo", e.target.value)} />
            </div>
          </Group>

          <Group title="Purchase">
            <div className="grid gap-4 sm:grid-cols-3">
              <TextField
                label="Price"
                name="price"
                optional
                inputMode="decimal"
                suffix={currencySymbol()}
                value={basics.price}
                onChange={(e) => setBasic("price", e.target.value)}
                error={err("what", "price")}
              />
              <DateField
                label="Purchase date"
                name="purchase_date"
                optional
                value={basics.purchaseDate}
                onChange={(v) => setBasic("purchaseDate", v)}
                max={todayIso}
                error={err("what", "purchase_date")}
                timeZone={timeZone}
              />
              {installationLocked ? (
                <TextField label="Installation date" name="installation_date_locked" disabled value={formatDate(asset?.installationDate)} help="Locked once the asset exists." />
              ) : (
                <DateField
                  label="Installation date"
                  name="installation_date"
                  optional
                  value={basics.installationDate}
                  onChange={(v) => setBasic("installationDate", v)}
                  min={purchaseIso ?? undefined}
                  max={todayIso}
                  error={err("what", "installation_date")}
                  timeZone={timeZone}
                  help="Locked once saved. Checklists can count from it."
                />
              )}
            </div>
            <div className="flex flex-col gap-1 sm:max-w-[420px]">
              <SelectField label="Bought from" name="purchased_from_select" value={purchasedFrom} onChange={(e) => setPurchasedFrom(e.target.value)} options={vendorOptions("Not recorded")} />
              {addVendorButton("purchase")}
            </div>
          </Group>

          <Group title="Who looks after it">
            <SelectField
              label="Assigned to"
              name="assigned_to"
              optional
              value={basics.assignedTo}
              onChange={(e) => setBasic("assignedTo", e.target.value)}
              options={[{ value: "", label: "No one" }, ...refs.people.map((p) => ({ value: p.id, label: `${p.name} · ${p.email}` }))]}
              className="sm:max-w-[420px]"
            />
            <TextField label="Note" name="notes" optional maxLength={1000} value={basics.notes} onChange={(e) => setBasic("notes", e.target.value)} placeholder="Anything the next person should know" />
          </Group>
        </section>

        {/* Where it is */}
        <section hidden={key !== "where"} className="flex flex-col gap-5">
          <Group title="Where it is">
            <div className="grid gap-4 sm:grid-cols-3">
              <SelectField
                label="Campus"
                name="campus_id"
                value={campusId}
                onChange={(e) => {
                  setCampusId(e.target.value);
                  setBuildingId("");
                  setRoomId("");
                }}
                options={[{ value: "", label: "Choose…" }, ...refs.campuses.map((c) => ({ value: c.id, label: c.name }))]}
              />
              <SelectField
                label="Building or block"
                name="building_id"
                value={buildingId}
                disabled={!campusId}
                onChange={(e) => {
                  setBuildingId(e.target.value);
                  setRoomId("");
                }}
                options={[{ value: "", label: campusId ? "Choose…" : "Choose a campus first" }, ...buildings.map((b) => ({ value: b.id, label: b.name }))]}
              />
              <SelectField
                label="Room or area"
                name="room_id"
                value={roomId}
                disabled={!buildingId}
                error={err("where", "room_id")}
                onChange={(e) => {
                  setRoomId(e.target.value);
                  touch("room_id");
                }}
                options={[{ value: "", label: buildingId ? "Choose…" : "Choose a building first" }, ...roomsHere.map((r) => ({ value: r.id, label: `${r.name} · ${r.code}` }))]}
              />
            </div>
            {buildingId && roomsHere.length === 0 && <p className="text-small text-text-3">This building has no rooms yet.</p>}
            {refs.buildings.length > 0 && options && <AddButton onClick={() => setAdding("room")}>Add a room</AddButton>}
          </Group>
        </section>

        {/* Specifications */}
        <section hidden={key !== "specs"} className="flex flex-col gap-5">
          <Group title="Specifications">
            {!sub ? (
              <p className="text-small text-text-3">Choose a sub-category in step 1 to see its fields.</p>
            ) : sub.fields.length === 0 ? (
              <p className="text-small text-text-3">
                {sub.name} has no extra fields. <Link href="/admin/categories">Add them in Categories</Link> if assets of this kind need any.
              </p>
            ) : (
              <>
                <p className="-mt-1 text-small text-text-3">
                  These fields come from {sub.name}. Change them in <Link href="/admin/categories">Categories</Link>.
                </p>
                <div className="grid gap-4 sm:grid-cols-2">
                  {sub.fields.map((f) => {
                    const k = `spec:${f.key}`;
                    const value = specs[f.key] ?? "";
                    const set = (v: string) => {
                      setSpecs((s) => ({ ...s, [f.key]: v }));
                      touch(k);
                    };
                    return f.type === "date" ? (
                      <DateField key={`${sub.id}-${f.key}`} label={f.label} name={k} optional={!f.required} value={value} onChange={set} error={err("specs", k)} timeZone={timeZone} />
                    ) : (
                      <TextField
                        key={`${sub.id}-${f.key}`}
                        label={f.label}
                        name={k}
                        optional={!f.required}
                        maxLength={200}
                        inputMode={f.type === "number" ? "decimal" : undefined}
                        suffix={f.unit ?? undefined}
                        value={value}
                        onChange={(e) => set(e.target.value)}
                        error={err("specs", k)}
                      />
                    );
                  })}
                </div>
              </>
            )}
          </Group>
        </section>

        {/* Warranty & AMC (new assets) */}
        {!asset && (
          <section hidden={key !== "cover"} className="flex flex-col gap-5">
            <Group title="Warranty">
              <CoverEditor
                prefix="w"
                what="warranty"
                cover={warranty}
                setCover={(c) => setWarranty(c)}
                auto={warrantyAuto}
                autoNote={purchaseIso ? `Starts on the purchase date (${formatDate(purchaseIso)}) unless you change it.` : "Enter the purchase date in step 1 to work the end out from a length; until then, type both dates."}
                defaultStart={purchaseIso ? formatDate(purchaseIso) : ""}
                endsOn={w.endsOn}
                err={(k) => err("cover", k)}
                touch={touch}
                vendorSelect={
                  <div className="flex flex-col gap-1">
                    <SelectField label="Given by" name="w_vendor" optional value={warranty.vendorId} onChange={(e) => setWarranty((c) => ({ ...c, vendorId: e.target.value }))} options={vendorOptions("The maker (not a vendor)")} />
                    {addVendorButton("warranty")}
                  </div>
                }
                timeZone={timeZone}
              />
            </Group>

            <Group title="Extended warranty">
              <CoverEditor
                prefix="x"
                what="extended warranty"
                cover={extended}
                setCover={(c) => setExtended(c)}
                auto={extendedAuto}
                autoNote={warrantyEndIso ? `Starts the day after the warranty ends (${formatDate(addDays(warrantyEndIso, 1))}).` : "It starts after the warranty ends. With no warranty above, type both dates."}
                defaultStart={warrantyEndIso ? formatDate(addDays(warrantyEndIso, 1)) : ""}
                endsOn={x.endsOn}
                err={(k) => err("cover", k)}
                touch={touch}
                vendorSelect={
                  <div className="flex flex-col gap-1">
                    <SelectField label="Given by" name="x_vendor" optional value={extended.vendorId} onChange={(e) => setExtended((c) => ({ ...c, vendorId: e.target.value }))} options={vendorOptions("The maker (not a vendor)")} />
                    {addVendorButton("extended")}
                  </div>
                }
                timeZone={timeZone}
              />
            </Group>

            <Group title="AMC">
              <div className="flex flex-col gap-2 text-[13.5px]" role="radiogroup" aria-label="AMC">
                {(
                  [
                    ["none", "No AMC"],
                    ["existing", `Add it to an AMC that already exists${options?.amcs.length ? ` (${options.amcs.length})` : " (none yet)"}`],
                    ["new", "A new AMC"],
                  ] as const
                ).map(([value, label]) => (
                  <label key={value} className="flex items-center gap-2">
                    <input
                      type="radio"
                      name="amc_mode"
                      value={value}
                      checked={amcMode === value}
                      disabled={value === "existing" && !options?.amcs.length}
                      onChange={() => setAmcMode(value)}
                      className="accent-(--color-primary)"
                    />
                    {label}
                  </label>
                ))}
              </div>
              {amcMode === "existing" && (
                <SelectField
                  label="AMC"
                  name="amc_existing"
                  value={amcExisting}
                  error={err("cover", "amc_existing")}
                  onChange={(e) => {
                    setAmcExisting(e.target.value);
                    touch("amc_existing");
                  }}
                  options={[
                    { value: "", label: "Choose…" },
                    ...(options?.amcs ?? []).map((c) => ({
                      value: c.id,
                      label: `${c.code} · ${c.vendorName} · ${formatDate(c.startsOn)} to ${formatDate(c.endsOn)} · ${c.assets} ${c.assets === 1 ? "asset" : "assets"}`,
                    })),
                  ]}
                  help="The asset joins that contract, with its dates and vendor."
                />
              )}
              {amcMode === "new" && (
                <>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <SelectField
                      label="Kind"
                      name="amc_kind"
                      value={amc.kind}
                      onChange={(e) => setAmc((a) => ({ ...a, kind: e.target.value as typeof a.kind }))}
                      options={[
                        { value: "amc", label: KIND_LABEL.amc },
                        { value: "camc", label: KIND_LABEL.camc },
                      ]}
                    />
                    <div className="flex flex-col gap-1">
                      <SelectField
                        label="Serviced by"
                        name="amc_vendor"
                        value={amc.vendorId}
                        error={err("cover", "amc_vendor")}
                        onChange={(e) => {
                          setAmc((a) => ({ ...a, vendorId: e.target.value }));
                          touch("amc_vendor");
                        }}
                        options={vendorOptions("Choose…")}
                      />
                      {addVendorButton("amc")}
                    </div>
                  </div>
                  <div className="grid gap-4 sm:grid-cols-3">
                    <DateField
                      label="From"
                      name="amc_starts"
                      value={amc.startsOn}
                      error={err("cover", "amc_starts")}
                      onChange={(v) => {
                        setAmc((a) => ({ ...a, startsOn: v }));
                        touch("amc_starts");
                      }}
                      timeZone={timeZone}
                    />
                    <DateField
                      label="To"
                      name="amc_ends"
                      value={amc.endsOn}
                      min={parseDisplayDate(amc.startsOn) ?? undefined}
                      error={err("cover", "amc_ends")}
                      onChange={(v) => {
                        setAmc((a) => ({ ...a, endsOn: v }));
                        touch("amc_ends");
                      }}
                      timeZone={timeZone}
                    />
                    <TextField
                      label="Cost"
                      name="amc_cost"
                      optional
                      inputMode="decimal"
                      suffix={currencySymbol()}
                      value={amc.cost}
                      error={err("cover", "amc_cost")}
                      onChange={(e) => {
                        setAmc((a) => ({ ...a, cost: e.target.value }));
                        touch("amc_cost");
                      }}
                    />
                  </div>
                  <TextField label="Contract number" name="amc_no" optional maxLength={60} className="sm:max-w-[320px]" value={amc.contractNo} onChange={(e) => setAmc((a) => ({ ...a, contractNo: e.target.value }))} />
                </>
              )}
              <p className="text-xs text-text-3">More assets can join an AMC later on Warranty &amp; AMC.</p>
            </Group>
          </section>
        )}

        {/* Maintenance (new assets) */}
        {!asset && (
          <section hidden={key !== "maintenance"} className="flex flex-col gap-5">
            {kinds.length === 0 ? (
              <Group title="Maintenance">
                <p className="text-small text-text-3">Preventive maintenance and inspections aren&apos;t switched on for your organisation.</p>
              </Group>
            ) : !sub ? (
              <Group title="Maintenance">
                <p className="text-small text-text-3">Choose a sub-category in step 1 to see its checklists.</p>
              </Group>
            ) : (
              kinds.map((kind) => {
                const usual = sub.templateIds.map((id) => templateById.get(id)).filter((t): t is Template => Boolean(t && t.kind === kind));
                const others = templates.filter((t) => t.kind === kind && !sub.templateIds.includes(t.id));
                const label = kind === "pm" ? "PM" : "inspection";
                return (
                  <Group key={kind} title={kind === "pm" ? "Preventive maintenance (PM)" : "Inspections"}>
                    {usual.length === 0 ? (
                      <p className="text-small text-text-3">{sub.name} has no {label} checklists yet. Add one below.</p>
                    ) : (
                      <ul className="flex flex-col gap-3">
                        {usual.map((t) => {
                          const pick = picks.find((c) => c.templateId === t.id);
                          return (
                            <li key={t.id} className={cn("rounded-sm border border-border p-3", pick && "border-primary/50 bg-primary-weak/40")}>
                              <label className="flex items-start gap-2 text-[13.5px]">
                                <input
                                  type="checkbox"
                                  checked={Boolean(pick)}
                                  onChange={(e) =>
                                    e.target.checked ? void addChecklist(t) : setChosen((list) => (list ?? []).filter((c) => c.templateId !== t.id))
                                  }
                                  className="mt-0.5 accent-(--color-primary)"
                                />
                                <span className="flex flex-col">
                                  <span className="font-medium">{t.title}</span>
                                  <span className="text-xs text-text-3">
                                    {REPEAT_LABEL[t.repeats]} · {t.items} {t.items === 1 ? "item" : "items"}
                                  </span>
                                </span>
                              </label>
                              {pick && (
                                <FirstDuePicker
                                  template={t}
                                  pick={pick}
                                  installationIso={installationIso}
                                  todayIso={todayIso}
                                  due={dueOf(pick)}
                                  error={err("maintenance", `due:${t.id}`)}
                                  onChange={(change) => setPick(t.id, change)}
                                  timeZone={timeZone}
                                />
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    )}
                    <div className="flex flex-wrap items-end gap-2">
                      {others.length > 0 && (
                        <SelectField
                          label={`Add another ${label} checklist to ${sub.name}`}
                          name={`add_${kind}`}
                          optional
                          value=""
                          disabled={Boolean(linking)}
                          onChange={(e) => {
                            const t = templateById.get(e.target.value);
                            if (t) void addChecklist(t);
                          }}
                          options={[{ value: "", label: "Choose…" }, ...others.map((t) => ({ value: t.id, label: `${t.title} · ${REPEAT_LABEL[t.repeats]}` }))]}
                          className="min-w-64 flex-1"
                        />
                      )}
                      <Button type="button" variant="secondary" size="sm" onClick={() => setTemplateKind(kind)}>
                        <Plus aria-hidden /> Create a new {label} checklist
                      </Button>
                    </div>
                  </Group>
                );
              })
            )}
            {linking && <p className="text-small text-text-3">Adding the checklist to {sub?.name}…</p>}
            {linkError && <p className="text-small font-medium text-danger">{linkError}</p>}
            {picks.length > 0 && <p className="text-xs text-text-3">Each checklist then repeats on its own interval from when the job is done. Its first job waits to be assigned.</p>}
          </section>
        )}

        {/* Documents (new assets) */}
        {!asset && (
          <section hidden={key !== "documents"} className="flex flex-col gap-5">
            <Group title="Documents">
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="secondary" size="sm" disabled={Boolean(uploading)} onClick={() => docsInput.current?.click()}>
                  <Upload aria-hidden /> {uploading ? `Uploading ${uploading}…` : "Upload files"}
                </Button>
                <input
                  ref={docsInput}
                  type="file"
                  multiple
                  accept="application/pdf,image/jpeg,image/png,image/webp,.docx"
                  className="hidden"
                  tabIndex={-1}
                  aria-hidden
                  onChange={(e) => {
                    const files = e.target.files ? Array.from(e.target.files) : [];
                    e.target.value = "";
                    void chooseDocuments(files);
                  }}
                />
                <Button type="button" variant="secondary" size="sm" onClick={() => setLibraryOpen(true)} disabled={!options?.library.length}>
                  <Library aria-hidden /> Choose from the library{libraryIds.length ? ` (${libraryIds.length})` : ""}
                </Button>
              </div>
              {docError && <p className="text-xs font-medium text-danger">{docError}</p>}
              {tried.has("documents") && problems.documents.uploading && <p className="text-xs font-medium text-danger">{problems.documents.uploading}</p>}
              {uploads.length === 0 && libraryIds.length === 0 ? (
                <p className="text-small text-text-3">Invoice, user guide, warranty card: PDF, photos or Word, up to 25 MB each.</p>
              ) : (
                <ul className="flex flex-col divide-y divide-border rounded-sm border border-border">
                  {uploads.map((u) => {
                    const problem = err("documents", `doc:${u.key}`);
                    return (
                      <li key={u.key} className="flex flex-wrap items-center gap-2 px-3 py-2">
                        <FileText aria-hidden className="size-4 flex-none text-text-3" />
                        <span className="flex min-w-40 flex-1 flex-col gap-1">
                          <input
                            aria-label={`Title for ${u.fileName}`}
                            aria-invalid={problem ? true : undefined}
                            value={u.title}
                            maxLength={120}
                            onChange={(e) => {
                              setUploads((l) => l.map((x) => (x.key === u.key ? { ...x, title: e.target.value } : x)));
                              touch(`doc:${u.key}`);
                            }}
                            className={cn(inputClass, "h-8")}
                          />
                          {problem && <span className="text-xs font-medium text-danger">{problem}</span>}
                        </span>
                        <select
                          aria-label={`Kind of ${u.fileName}`}
                          value={u.docType}
                          onChange={(e) => setUploads((l) => l.map((x) => (x.key === u.key ? { ...x, docType: e.target.value as DocumentType } : x)))}
                          className={cn(inputClass, "h-8 w-auto")}
                        >
                          {DOC_TYPES.map((t) => (
                            <option key={t} value={t}>
                              {DOC_TYPE_LABEL[t]}
                            </option>
                          ))}
                        </select>
                        <Button type="button" variant="ghost" size="icon-sm" aria-label={`Remove ${u.fileName}`} onClick={() => setUploads((l) => l.filter((x) => x.key !== u.key))}>
                          <Trash2 aria-hidden />
                        </Button>
                      </li>
                    );
                  })}
                  {libraryIds.map((id) => {
                    const d = options?.library.find((x) => x.id === id);
                    return (
                      <li key={id} className="flex items-center gap-2 px-3 py-2 text-[13.5px]">
                        <Library aria-hidden className="size-4 flex-none text-text-3" />
                        <span className="min-w-0 flex-1 truncate">
                          <span className="id text-text-3">{d?.code}</span> {d?.title}
                        </span>
                        <Button type="button" variant="ghost" size="icon-sm" aria-label={`Don't attach ${d?.title ?? "it"}`} onClick={() => setLibraryIds((l) => l.filter((x) => x !== id))}>
                          <X aria-hidden />
                        </Button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Group>
          </section>
        )}

        {/* Review */}
        <section hidden={key !== "review"} className="flex flex-col gap-5">
          <Group title="Review">
            <Facts
              rows={[
                { label: "Name", value: [basics.name, [category?.name, sub?.name].filter(Boolean).join(" › ")].filter(Boolean).join(" · ") },
                { label: "Photo", value: photo.path ? "Added" : "None" },
                { label: "Make", value: [basics.manufacturer, basics.model, basics.serialNo].filter(Boolean).join(" · ") || "—" },
                {
                  label: "Purchase",
                  value:
                    [basics.price && `${currencySymbol()} ${basics.price}`, basics.purchaseDate && `on ${basics.purchaseDate}`, purchasedFrom && `from ${vendorName(purchasedFrom)}`]
                      .filter(Boolean)
                      .join(" ") || "—",
                },
                { label: "Installed", value: (installationLocked ? formatDate(asset?.installationDate) : basics.installationDate) || "—" },
                {
                  label: "SLA priority",
                  value: basics.slaPriority
                    ? PRIORITY_LABEL[basics.slaPriority as keyof typeof PRIORITY_LABEL]
                    : sub?.slaPriority
                      ? `${PRIORITY_LABEL[sub.slaPriority]} (from the sub-category)`
                      : "Requester chooses",
                },
                { label: "Assigned to", value: refs.people.find((p) => p.id === basics.assignedTo)?.name ?? "—" },
                {
                  label: "Where",
                  value:
                    [refs.campuses.find((c) => c.id === campusId)?.name, refs.buildings.find((b) => b.id === buildingId)?.name, rooms.find((r) => r.id === roomId)?.name]
                      .filter(Boolean)
                      .join(" › ") || "—",
                },
                {
                  label: "Specifications",
                  value: (sub?.fields ?? []).map((f) => specs[f.key]?.trim() && `${f.label}: ${specs[f.key].trim()}${f.unit ? ` ${f.unit}` : ""}`).filter(Boolean).join(" · ") || "—",
                },
                ...(asset
                  ? []
                  : [
                      { label: "Warranty", value: warranty.on ? `${w.startsOn} to ${w.endsOn}${warranty.vendorId ? ` · ${vendorName(warranty.vendorId)}` : " · the maker"}` : "None" },
                      { label: "Extended warranty", value: extended.on ? `${x.startsOn} to ${x.endsOn}${extended.vendorId ? ` · ${vendorName(extended.vendorId)}` : " · the maker"}` : "None" },
                      {
                        label: "AMC",
                        value: (() => {
                          if (amcMode === "existing") {
                            const c = options?.amcs.find((a) => a.id === amcExisting);
                            return c ? `Added to ${c.code} (${c.vendorName}, to ${formatDate(c.endsOn)})` : "—";
                          }
                          if (amcMode === "new") return `New ${KIND_LABEL[amc.kind]} with ${vendorName(amc.vendorId) ?? "—"}, ${amc.startsOn} to ${amc.endsOn}`;
                          return "None";
                        })(),
                      },
                      {
                        label: "Documents",
                        value: [libraryIds.length && `${libraryIds.length} from the library`, uploads.length && `${uploads.length} uploaded`].filter(Boolean).join(", ") || "None",
                      },
                    ]),
              ]}
            />
          </Group>
          {!asset && (
            <Group title="First PM and inspection jobs">
              {picks.length === 0 ? (
                <p className="text-small text-text-3">No checklists chosen. They can be started later from the asset&apos;s page.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-cell">
                    <thead>
                      <tr className="text-left text-xs text-text-3">
                        <th className="py-1.5 pr-3 font-medium">Checklist</th>
                        <th className="py-1.5 pr-3 font-medium">Kind</th>
                        <th className="py-1.5 pr-3 font-medium">How often</th>
                        <th className="py-1.5 pr-3 font-medium">Can start from</th>
                        <th className="py-1.5 pr-3 font-medium">First due</th>
                        <th className="py-1.5 font-medium">Counted from</th>
                      </tr>
                    </thead>
                    <tbody>
                      {picks.map((c) => {
                        const t = templateById.get(c.templateId);
                        const due = dueOf(c);
                        if (!t) return null;
                        return (
                          <tr key={c.templateId} className="border-t border-border align-top">
                            <td className="py-2 pr-3">
                              <span className="font-medium">{t.title}</span>
                              <span className="block text-xs text-text-3">
                                {t.items} {t.items === 1 ? "item" : "items"}
                              </span>
                            </td>
                            <td className="py-2 pr-3">{t.kind === "pm" ? "PM" : "Inspection"}</td>
                            <td className="py-2 pr-3">{REPEAT_LABEL[t.repeats]}</td>
                            <td className="py-2 pr-3 tabular-nums">{due ? formatDate(canStartFrom(due, t.repeats)) || "—" : "—"}</td>
                            <td className="py-2 pr-3 font-medium tabular-nums">{due ? formatDate(due) : "—"}</td>
                            <td className="py-2 text-text-2">{c.mode === "installation" ? "The installation date" : c.mode === "today" ? "Today" : "A date you chose"}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </Group>
          )}
          <p className="text-small text-text-3">
            {asset
              ? "Saving keeps the asset's number and QR code. Its warranty, AMC, schedules and documents are on its page."
              : "Saving gives the asset its AST- number and QR code, then records its warranty and AMC, starts its schedules and attaches its documents. The installation date is locked once saved."}
          </p>
        </section>

        <div className="flex flex-wrap items-center gap-2 border-t border-border pt-4">
          <Button type="button" variant="secondary" asChild>
            <Link href={asset ? `/admin/assets/${asset.code}` : "/admin/assets"}>Cancel</Link>
          </Button>
          <span className="flex-1" />
          {step > 0 && (
            <Button type="button" variant="secondary" onClick={() => go(step - 1)}>
              Back
            </Button>
          )}
          {key !== "review" && (
            <Button type="button" variant={asset ? "secondary" : "default"} onClick={() => go(step + 1)}>
              Continue
            </Button>
          )}
          {(key === "review" || asset) && (
            <Button type="submit" loading={pending}>
              {asset ? "Save changes" : "Create asset"}
            </Button>
          )}
        </div>
      </div>

      {vendorFor && (
        <VendorDialog
          vendor={null}
          categories={refs.categories}
          onClose={() => setVendorFor(null)}
          onDone={() => setVendorFor(null)}
          onCreated={(v) => {
            setVendors((list) => [...list, v].sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" })));
            if (vendorFor === "purchase") setPurchasedFrom(v.id);
            if (vendorFor === "warranty") setWarranty((c) => ({ ...c, vendorId: v.id }));
            if (vendorFor === "extended") setExtended((c) => ({ ...c, vendorId: v.id }));
            if (vendorFor === "amc") setAmc((a) => ({ ...a, vendorId: v.id }));
          }}
        />
      )}

      {adding === "category" && (
        <CategoryDialog
          category={null}
          save={(prev, fd) => saveCategory(null, prev, fd)}
          onClose={() => setAdding(null)}
          note="It is added to Categories and chosen for this asset. Add its sub-category next."
          onDone={(r) => {
            setAdding(null);
            if (!r.id || !r.name) return;
            setCategories((list) => [...list, { id: r.id!, name: r.name!, code: r.code ?? "" }].sort((a, b) => a.name.localeCompare(b.name)));
            setCategoryId(r.id);
            setSubId("");
            setChosen(null);
            touch("category_id");
          }}
        />
      )}

      {adding === "sub" && category && (
        <SubCategoryDialog
          sub={null}
          category={category}
          mode="admin"
          templates={templates.map<TemplateChoice>((t) => ({ id: t.id, title: t.title, kind: t.kind, repeats: t.repeats }))}
          kinds={kinds}
          save={(prev, fd) => saveSubCategory(null, category.id, prev, fd)}
          onClose={() => setAdding(null)}
          onDone={(r) => {
            setAdding(null);
            const saved = r;
            if (!saved.id || !saved.name) return;
            setSubCategories((list) => [
              ...list,
              {
                id: saved.id!,
                name: saved.name!,
                code: saved.code ?? "",
                categoryId: category.id,
                slaPriority: saved.slaPriority ?? null,
                fields: saved.fields ?? [],
                templateIds: saved.templateIds ?? [],
              },
            ]);
            setSubId(saved.id);
            setChosen(null);
            touch("sub_category_id");
          }}
        />
      )}

      {adding === "room" && options && (
        <RoomDialog
          room={null}
          defaultBuilding={buildingId || null}
          buildings={refs.buildings.map((b) => ({ value: b.id, label: [refs.campuses.find((c) => c.id === b.campusId)?.name, b.name].filter(Boolean).join(" › ") }))}
          floorsByBuilding={options.floorsByBuilding}
          roomTypes={options.roomTypes}
          showReservable={modules.includes("reservations")}
          onClose={() => setAdding(null)}
          onDone={(r) => {
            setAdding(null);
            if (!r.id || !r.code || !r.name || !r.buildingId) return;
            const b = refs.buildings.find((x) => x.id === r.buildingId);
            setRooms((list) => [...list, { id: r.id!, code: r.code!, name: r.name!, buildingId: r.buildingId! }]);
            if (b) setCampusId(b.campusId);
            setBuildingId(r.buildingId);
            setRoomId(r.id);
            touch("room_id");
          }}
        />
      )}

      {templateKind && (
        <Dialog open onOpenChange={(o) => !o && setTemplateKind(null)}>
          <DialogContent size="lg">
            <DialogHeader>
              <DialogTitle className="text-card-title">New {templateKind === "pm" ? "PM" : "inspection"} checklist</DialogTitle>
              <DialogDescription>
                It is saved to Checklist templates, added to {sub?.name ?? "the sub-category"}&apos;s checklists, and ticked for this asset.
              </DialogDescription>
            </DialogHeader>
            <TemplateEditor
              kind={templateKind}
              template={null}
              usedBy={[]}
              inline={{
                onCancel: () => setTemplateKind(null),
                onSaved: (t) => {
                  const made: Template = { id: t.id, title: t.title, kind: t.kind === "pm" ? "pm" : "inspection", repeats: t.repeats, items: t.items };
                  setTemplates((list) => [...list, made]);
                  setTemplateKind(null);
                  void addChecklist(made);
                },
              }}
            />
          </DialogContent>
        </Dialog>
      )}

      {libraryOpen && options && <LibraryPicker library={options.library} chosen={libraryIds} onClose={() => setLibraryOpen(false)} onChoose={setLibraryIds} />}
    </form>
  );
}

/** A warranty or extended warranty: on/off, then a length (the end is
 *  worked out) when the start day is known, or both dates typed. */
function CoverEditor({
  prefix,
  what,
  cover,
  setCover,
  auto,
  autoNote,
  defaultStart,
  endsOn,
  err,
  touch,
  vendorSelect,
  timeZone,
}: {
  prefix: "w" | "x";
  what: string;
  cover: Cover;
  setCover: (c: Cover) => void;
  auto: boolean;
  autoNote: string;
  defaultStart: string;
  endsOn: string;
  err: (k: string) => string | undefined;
  touch: (k: string) => void;
  vendorSelect: ReactNode;
  timeZone: string;
}) {
  const set = (change: Partial<Cover>, field?: string) => {
    setCover({ ...cover, ...change });
    if (field) touch(`${prefix}_${field}`);
  };
  const startIso = parseDisplayDate(cover.startsOn);
  return (
    <>
      <label className="flex items-center gap-2 text-[13.5px]">
        <input
          type="checkbox"
          checked={cover.on}
          onChange={(e) => set({ on: e.target.checked, startsOn: e.target.checked && !cover.startsOn ? defaultStart : cover.startsOn })}
          className="accent-(--color-primary)"
        />
        It has {what === "warranty" ? "a warranty" : "an extended warranty"}
      </label>
      {cover.on && (
        <>
          <p className="-mt-1 text-small text-text-3">{autoNote}</p>
          {auto ? (
            <div className="grid gap-4 sm:grid-cols-3">
              <SelectField
                label="How long"
                name={`${prefix}_length`}
                value={cover.length}
                onChange={(e) => set({ length: e.target.value as CoverLength }, "count")}
                options={COVER_LENGTHS.map((l) => ({ value: l.value, label: l.label }))}
              />
              {cover.length === "custom" ? (
                <div className="flex items-end gap-2">
                  <TextField
                    label="Length"
                    name={`${prefix}_count`}
                    inputMode="numeric"
                    maxLength={3}
                    value={cover.customCount}
                    onChange={(e) => set({ customCount: e.target.value }, "count")}
                    error={err(`${prefix}_count`)}
                    className="w-24"
                  />
                  <SelectField
                    label="Unit"
                    name={`${prefix}_unit`}
                    value={cover.customUnit}
                    onChange={(e) => set({ customUnit: e.target.value as Cover["customUnit"] }, "count")}
                    options={[
                      { value: "months", label: "Months" },
                      { value: "years", label: "Years" },
                    ]}
                    className="flex-1"
                  />
                </div>
              ) : (
                <span className="max-sm:hidden" />
              )}
              <span className="max-sm:hidden" />
              <DateField label="From" name={`${prefix}_starts`} value={cover.startsOn} onChange={(v) => set({ startsOn: v }, "starts")} error={err(`${prefix}_starts`)} timeZone={timeZone} />
              <TextField label="To" name={`${prefix}_ends`} value={endsOn} readOnly disabled help="Worked out from the length." error={err(`${prefix}_ends`)} />
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              <DateField label="From" name={`${prefix}_starts`} value={cover.startsOn} onChange={(v) => set({ startsOn: v }, "starts")} error={err(`${prefix}_starts`)} timeZone={timeZone} />
              <DateField
                label="To"
                name={`${prefix}_ends`}
                value={cover.endsOn}
                min={startIso ?? undefined}
                onChange={(v) => set({ endsOn: v }, "ends")}
                error={err(`${prefix}_ends`)}
                timeZone={timeZone}
              />
            </div>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            {vendorSelect}
            <TextField
              label={what === "warranty" ? "Warranty or card number" : "Extended warranty number"}
              name={`${prefix}_no`}
              optional
              maxLength={60}
              value={cover.contractNo}
              onChange={(e) => set({ contractNo: e.target.value })}
            />
          </div>
        </>
      )}
    </>
  );
}

/** How a checklist's first job is dated: from the installation, from today,
 *  or a date chosen (owner, 10-12-2026). */
function FirstDuePicker({
  template,
  pick,
  installationIso,
  todayIso,
  due,
  error,
  onChange,
  timeZone,
}: {
  template: Template;
  pick: Chosen;
  installationIso: string | null;
  todayIso: string;
  due: string | null;
  error?: string;
  onChange: (change: Partial<Chosen>) => void;
  timeZone: string;
}) {
  const fromInstall = dueFromInstallation(installationIso, template.repeats, todayIso);
  const fromToday = firstDueFor("today", { installationIso, repeats: template.repeats, today: todayIso, custom: "" });
  const name = `due_mode_${template.id}`;
  const opens = due ? canStartFrom(due, template.repeats) : null;
  return (
    <fieldset className="mt-3 flex flex-col gap-2 border-t border-border pt-3 text-[13.5px]">
      <legend className="sr-only">First due date for {template.title}</legend>
      <span className="text-xs font-medium text-text-2">First job due</span>
      <label className={cn("flex items-center gap-2", !fromInstall && "text-text-3")}>
        <input type="radio" name={name} checked={pick.mode === "installation"} disabled={!fromInstall} onChange={() => onChange({ mode: "installation" })} className="accent-(--color-primary)" />
        From the installation date
        <span className="text-text-3">
          {fromInstall
            ? `· ${formatDate(fromInstall)}`
            : installationIso
              ? "· nothing within 2 years"
              : "· no installation date in step 1"}
        </span>
      </label>
      <label className="flex items-center gap-2">
        <input type="radio" name={name} checked={pick.mode === "today"} onChange={() => onChange({ mode: "today" })} className="accent-(--color-primary)" />
        From today, one {REPEAT_LABEL[template.repeats].toLowerCase()} interval on
        <span className="text-text-3">· {fromToday ? formatDate(fromToday) : "—"}</span>
      </label>
      <div className="flex flex-wrap items-start gap-2">
        <label className="flex h-9 items-center gap-2">
          <input type="radio" name={name} checked={pick.mode === "custom"} onChange={() => onChange({ mode: "custom" })} className="accent-(--color-primary)" />
          Another date
        </label>
        {pick.mode === "custom" && (
          <DateField
            label="First due"
            name={`due_${template.id}`}
            value={pick.custom}
            min={todayIso}
            onChange={(v) => onChange({ custom: v })}
            error={error}
            timeZone={timeZone}
            className="w-52"
          />
        )}
      </div>
      {error && pick.mode !== "custom" && <p className="text-xs font-medium text-danger">{error}</p>}
      {due && (
        <p className="text-xs text-text-2">
          Due {formatDate(due)}
          {opens ? ` · can start from ${formatDate(opens)}` : ""}
        </p>
      )}
    </fieldset>
  );
}

function AddButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <Button type="button" variant="ghost" size="sm" className="self-start" onClick={onClick}>
      <Plus aria-hidden /> {children}
    </Button>
  );
}

function Facts({ rows }: { rows: { label: string; value: string }[] }) {
  return (
    <dl className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-2 text-cell max-sm:grid-cols-1">
      {rows.map((s) => (
        <div key={s.label} className="contents">
          <dt className="text-text-3">{s.label}</dt>
          <dd className="min-w-0 break-words max-sm:mb-1">{s.value}</dd>
        </div>
      ))}
    </dl>
  );
}

function guessType(name: string): DocumentType {
  const n = name.toLowerCase();
  if (/invoice|bill/.test(n)) return "invoice";
  if (/warrant/.test(n)) return "warranty";
  if (/manual|guide/.test(n)) return "user_guide";
  if (/amc/.test(n)) return "amc_contract";
  return "other";
}

/** Choose documents already in the library (no form: it sits inside the wizard's). */
function LibraryPicker({
  library,
  chosen,
  onClose,
  onChoose,
}: {
  library: WizardOptions["library"];
  chosen: string[];
  onClose: () => void;
  onChoose: (ids: string[]) => void;
}) {
  const [find, setFind] = useState("");
  const [ids, setIds] = useState<string[]>(chosen);
  const shown = useMemo(() => {
    const q = find.trim().toLowerCase();
    return library.filter((d) => !q || `${d.code} ${d.title} ${d.fileName}`.toLowerCase().includes(q)).slice(0, 200);
  }, [find, library]);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent size="md">
        <DialogHeader>
          <DialogTitle className="text-card-title">Choose from the library</DialogTitle>
          <DialogDescription>They are attached to the asset when you create it.</DialogDescription>
        </DialogHeader>
        <label className="relative">
          <Search aria-hidden className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-text-3" />
          <input aria-label="Find a document" placeholder="Number, title or file name" value={find} onChange={(e) => setFind(e.target.value)} className={cn(inputClass, "pl-8")} />
        </label>
        <ul className="flex max-h-80 flex-col overflow-y-auto">
          {shown.map((d) => (
            <li key={d.id}>
              <label className="flex items-center gap-2 rounded-xs px-1 py-1.5 text-[13.5px] hover:bg-sunken">
                <input
                  type="checkbox"
                  checked={ids.includes(d.id)}
                  onChange={(e) => setIds((l) => (e.target.checked ? [...l, d.id] : l.filter((x) => x !== d.id)))}
                  className="accent-(--color-primary)"
                />
                <span className="id text-text-3">{d.code}</span>
                <span className="min-w-0 flex-1 truncate">{d.title}</span>
                <span className="text-xs text-text-3">{DOC_TYPE_LABEL[d.docType as DocumentType] ?? ""}</span>
              </label>
            </li>
          ))}
          {shown.length === 0 && <li className="py-4 text-center text-small text-text-2">Nothing matches.</li>}
        </ul>
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="button"
            onClick={() => {
              onChoose(ids);
              onClose();
            }}
          >
            Attach{ids.length ? ` ${ids.length}` : ""}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="flex flex-col gap-4 rounded-md border border-border bg-surface p-5 max-sm:p-4">
      <legend className="sr-only">{title}</legend>
      <h2 className="text-card-title">{title}</h2>
      {children}
    </fieldset>
  );
}
