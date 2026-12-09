"use client";

import Link from "next/link";
import { useActionState, useMemo, useRef, useState, type ReactNode } from "react";
import { Check, CircleAlert, FileText, ImagePlus, Library, Plus, Search, Trash2, Upload, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DateField } from "@/components/ui/date-field";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { SelectField, TextField, inputClass } from "@/components/ui/field";
import { uploadFile } from "@/app/admin/documents/upload-file";
import { TemplateEditor } from "@/app/admin/templates/template-editor";
import { VendorDialog } from "@/app/admin/vendors/vendors-view";
import { NO_EXTRAS, type AssetExtras } from "@/lib/asset-extras";
import { specInputValue } from "@/lib/assets";
import { PRIORITY_LABEL, SLA_PRIORITIES } from "@/lib/categories";
import { KIND_LABEL } from "@/lib/contracts";
import { formatDate } from "@/lib/dates";
import { DOC_TYPES, DOC_TYPE_LABEL, type DocumentType } from "@/lib/documents";
import { initialActionState, type ActionState } from "@/lib/form-actions";
import type { AppModule } from "@/lib/modules";
import { currencySymbol } from "@/lib/money";
import { REPEAT_LABEL, type RepeatInterval } from "@/lib/templates";
import { cn } from "cn";
import { saveAsset } from "./actions";
import type { AssetRecord, AssetRefs, WizardOptions } from "./data";
import { uploadAssetPhoto } from "./upload-photo";

// Canvas 1c · Add / edit asset: a vertical stepper. Every field stays in one
// form, so one save sends it all; the database checks everything again. A
// new asset also gets its photo, warranty and AMC, PM and inspection
// schedules, and documents (owner, 21-11-2026); a missing vendor or
// checklist can be added in a modal without leaving the wizard.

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

type Summary = { label: string; value: string }[];
type Vendor = { id: string; code: string; name: string };
type Template = WizardOptions["templates"][number];
type Upload = AssetExtras["documents"]["uploads"][number] & { key: string };
type VendorTarget = "purchase" | "warranty" | "amc";

/** Starting values for a new asset (equipment received on a purchase
 *  order: name, price, purchase date, vendor, a note). */
export type AssetPrefill = Partial<Pick<AssetRecord, "name" | "model" | "price" | "purchaseDate" | "purchasedFromId" | "notes">>;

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
  /** Checklists, AMCs and the document library (new assets). */
  options?: WizardOptions;
  /** The current photo (edit), a short signed link. */
  photoUrl?: string | null;
  modules: readonly AppModule[];
  /** Today, DD-MM-YYYY, in the client's time zone. */
  today: string;
  timeZone: string;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  // The file choosers are opened from a button (a focused hidden input made
  // the whole screen jump when the file window opened).
  const photoInput = useRef<HTMLInputElement>(null);
  const docsInput = useRef<HTMLInputElement>(null);
  const seed: Partial<AssetRecord> | null = asset ?? prefill ?? null;
  const steps: StepKey[] = asset ? ["what", "where", "specs", "review"] : ["what", "where", "specs", "cover", "maintenance", "documents", "review"];
  const [step, setStep] = useState(0);
  const key = steps[step];
  const [errors, setErrors] = useState<string[]>([]);
  const [summary, setSummary] = useState<Summary>([]);

  const startSub = asset ? refs.subCategories.find((s) => s.id === asset.subCategoryId) : undefined;
  const startRoom = asset ? refs.rooms.find((r) => r.id === asset.roomId) : undefined;
  const startBuilding = startRoom ? refs.buildings.find((b) => b.id === startRoom.buildingId) : undefined;

  const [categoryId, setCategoryId] = useState(startSub?.categoryId ?? "");
  const [subId, setSubId] = useState(startSub?.id ?? "");
  const [campusId, setCampusId] = useState(startBuilding?.campusId ?? (refs.campuses.length === 1 ? refs.campuses[0].id : ""));
  const [buildingId, setBuildingId] = useState(startBuilding?.id ?? "");
  const [roomId, setRoomId] = useState(asset?.roomId ?? "");
  const [vendors, setVendors] = useState<Vendor[]>(refs.vendors);
  const [purchasedFrom, setPurchasedFrom] = useState(seed?.purchasedFromId ?? "");

  // Photo: uploaded straight to storage; the form sends its path.
  const [photo, setPhoto] = useState<{ path: string; url: string | null }>({ path: asset?.photoPath ?? "", url: photoUrl ?? null });
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);

  // Warranty and AMC.
  const [warranty, setWarranty] = useState({ on: false, kind: "warranty" as "warranty" | "extended_warranty", vendorId: "", contractNo: "", startsOn: "", endsOn: "" });
  const [amcMode, setAmcMode] = useState<"none" | "existing" | "new">("none");
  const [amcExisting, setAmcExisting] = useState("");
  const [amc, setAmc] = useState({ kind: "amc" as "amc" | "camc", vendorId: "", contractNo: "", startsOn: "", endsOn: "", cost: "", visits: "" });

  // Schedules: the sub-category's checklists are ticked when first shown.
  const [templates, setTemplates] = useState<Template[]>(options?.templates ?? []);
  const [picked, setPicked] = useState<string[] | null>(null);
  const [firstDue, setFirstDue] = useState(today);

  // Documents.
  const [libraryIds, setLibraryIds] = useState<string[]>([]);
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [uploading, setUploading] = useState<string | null>(null);
  const [docError, setDocError] = useState<string | null>(null);

  // Modals.
  const [vendorFor, setVendorFor] = useState<VendorTarget | null>(null);
  const [templateKind, setTemplateKind] = useState<"pm" | "inspection" | null>(null);
  const [libraryOpen, setLibraryOpen] = useState(false);

  const subs = refs.subCategories.filter((s) => s.categoryId === categoryId);
  const sub = refs.subCategories.find((s) => s.id === subId);
  const buildings = refs.buildings.filter((b) => b.campusId === campusId);
  const rooms = refs.rooms.filter((r) => r.buildingId === buildingId);
  const installationLocked = Boolean(asset?.installationDate);
  const pmOn = modules.includes("maintenance");
  const inspOn = modules.includes("inspections");
  const kinds = [...(pmOn ? (["pm"] as const) : []), ...(inspOn ? (["inspection"] as const) : [])];
  const chosen = picked ?? [];

  const extras: AssetExtras = asset
    ? NO_EXTRAS
    : {
        warranty: warranty.on ? { kind: warranty.kind, vendorId: warranty.vendorId || null, contractNo: warranty.contractNo, startsOn: warranty.startsOn, endsOn: warranty.endsOn } : null,
        amc:
          amcMode === "existing"
            ? { mode: "existing", contractId: amcExisting }
            : amcMode === "new"
              ? { mode: "new", ...amc }
              : null,
        schedules: { templateIds: chosen, firstDue: chosen.length ? firstDue : "" },
        documents: { libraryIds, uploads: uploads.map((u) => ({ path: u.path, fileName: u.fileName, title: u.title, docType: u.docType })) },
      };

  const [state, action, pending] = useActionState(
    async (prev: ActionState, formData: FormData) => saveAsset(asset?.id ?? null, prev, formData),
    initialActionState,
  );

  const field = (k: string) => String(new FormData(formRef.current ?? undefined).get(k) ?? "").trim();

  /** Problems a step must fix before moving on (the server checks again). */
  function check(upTo: StepKey): string[] {
    const fd = new FormData(formRef.current ?? undefined);
    const out: string[] = [];
    const reached = (k: StepKey) => steps.includes(k) && steps.indexOf(k) <= steps.indexOf(upTo);
    if (reached("what")) {
      if (!String(fd.get("name") ?? "").trim()) out.push("Enter the asset's name.");
      if (!subId) out.push("Choose a category and sub-category. It decides the specifications.");
      if (photoBusy) out.push("Wait for the photo to finish uploading.");
    }
    if (reached("where") && !roomId) out.push("Choose the room or area where the asset is.");
    if (reached("specs") && sub) {
      for (const f of sub.fields) {
        if (f.required && !String(fd.get(`spec:${f.key}`) ?? "").trim()) out.push(`Fill in “${f.label}”.`);
      }
    }
    if (reached("cover")) {
      if (warranty.on && (!warranty.startsOn || !warranty.endsOn)) out.push("Enter the warranty's start and end dates.");
      if (amcMode === "existing" && !amcExisting) out.push("Choose the AMC to add this asset to.");
      if (amcMode === "new") {
        if (!amc.vendorId) out.push("Choose the AMC vendor, or add one.");
        if (!amc.startsOn || !amc.endsOn) out.push("Enter the AMC's start and end dates.");
      }
    }
    if (reached("maintenance") && chosen.length && !firstDue) out.push("Enter the first due date for the schedules.");
    if (reached("documents") && uploading) out.push("Wait for the document to finish uploading.");
    return out;
  }

  function go(next: number) {
    if (next > step) {
      const problems = check(steps[Math.min(next - 1, steps.length - 2)]);
      setErrors(problems);
      if (problems.length) return;
    } else {
      setErrors([]);
    }
    const target = steps[next];
    // Sensible starting values the first time a step is shown.
    if (target === "cover" && !warranty.startsOn) {
      const start = field("installation_date") || field("purchase_date");
      if (start) setWarranty((w) => ({ ...w, startsOn: start }));
    }
    if (target === "maintenance" && picked === null) setPicked((sub?.templateIds ?? []).filter((id) => templates.some((t) => t.id === id)));
    if (target === "review") setSummary(buildSummary());
    setStep(next);
  }

  function buildSummary(): Summary {
    const v = field;
    const category = refs.categories.find((c) => c.id === categoryId);
    const room = refs.rooms.find((r) => r.id === roomId);
    const building = refs.buildings.find((b) => b.id === buildingId);
    const campus = refs.campuses.find((c) => c.id === campusId);
    const vendor = vendors.find((x) => x.id === purchasedFrom);
    const person = refs.people.find((x) => x.id === v("assigned_to"));
    const priority = v("sla_priority");
    const vendorName = (id: string) => vendors.find((x) => x.id === id)?.name;
    const lines: Summary = [
      { label: "Name", value: [v("name"), [category?.name, sub?.name].filter(Boolean).join(" › ")].filter(Boolean).join(" · ") },
      { label: "Photo", value: photo.path ? "Added" : "None" },
      { label: "Make", value: [v("manufacturer"), v("model"), v("serial_no")].filter(Boolean).join(" · ") || "—" },
      {
        label: "Purchase",
        value:
          [v("price") && `${currencySymbol()} ${v("price")}`, v("purchase_date") && `on ${v("purchase_date")}`, vendor && `from ${vendor.name}`]
            .filter(Boolean)
            .join(" ") || "—",
      },
      { label: "Installed", value: (installationLocked ? formatDate(asset?.installationDate) : v("installation_date")) || "—" },
      {
        label: "SLA priority",
        value: priority
          ? PRIORITY_LABEL[priority as keyof typeof PRIORITY_LABEL]
          : sub?.slaPriority
            ? `${PRIORITY_LABEL[sub.slaPriority]} (from the sub-category)`
            : "Requester chooses",
      },
      { label: "Assigned to", value: person?.name ?? "—" },
      { label: "Where", value: [campus?.name, building?.name, room?.name].filter(Boolean).join(" › ") || "—" },
      {
        label: "Specifications",
        value: sub?.fields.map((f) => v(`spec:${f.key}`) && `${f.label}: ${v(`spec:${f.key}`)}${f.unit ? ` ${f.unit}` : ""}`).filter(Boolean).join(" · ") || "—",
      },
    ];
    if (!asset) {
      const existing = options?.amcs.find((x) => x.id === amcExisting);
      lines.push(
        {
          label: "Warranty",
          value: warranty.on ? `${KIND_LABEL[warranty.kind]} ${warranty.startsOn} to ${warranty.endsOn}${warranty.vendorId ? ` · ${vendorName(warranty.vendorId)}` : ""}` : "None",
        },
        {
          label: "AMC",
          value:
            amcMode === "existing"
              ? existing
                ? `Added to ${existing.code} (${existing.vendorName}, to ${formatDate(existing.endsOn)})`
                : "—"
              : amcMode === "new"
                ? `New ${KIND_LABEL[amc.kind]} with ${vendorName(amc.vendorId) ?? "—"}, ${amc.startsOn} to ${amc.endsOn}`
                : "None",
        },
        {
          label: "Schedules",
          value: chosen.length ? `${chosen.map((id) => templates.find((t) => t.id === id)?.title).filter(Boolean).join(", ")}; first due ${firstDue}` : "None",
        },
        {
          label: "Documents",
          value: [libraryIds.length && `${libraryIds.length} from the library`, uploads.length && `${uploads.length} uploaded`].filter(Boolean).join(", ") || "None",
        },
      );
    }
    return lines;
  }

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
    if (!files?.length) return;
    setDocError(null);
    for (const file of Array.from(files)) {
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

  const vendorOptions = (none: string) => [{ value: "", label: none }, ...vendors.map((x) => ({ value: x.id, label: `${x.name} · ${x.code}` }))];
  const addVendorButton = (target: VendorTarget) => (
    <Button type="button" variant="ghost" size="sm" className="self-start" onClick={() => setVendorFor(target)}>
      <Plus aria-hidden /> Add a vendor
    </Button>
  );
  const serverError = state.error;

  return (
    <form ref={formRef} action={action} noValidate className="grid gap-6 lg:grid-cols-[220px_minmax(0,720px)]">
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
        {(errors.length > 0 || serverError) && (
          <div role="alert" className="flex gap-2 rounded-sm border border-danger/40 bg-danger-tint px-3 py-2 text-small text-danger-ink">
            <CircleAlert aria-hidden className="mt-0.5 size-4 flex-none" />
            <div className="flex flex-col gap-0.5">
              {errors.length > 1 && <span className="font-semibold">{errors.length} things need fixing before you continue</span>}
              {(errors.length ? errors : [serverError]).map((e) => (
                <span key={e}>{e}</span>
              ))}
            </div>
          </div>
        )}

        {/* What it is */}
        <section hidden={key !== "what"} className="flex flex-col gap-5">
          <Group title="What it is">
            <TextField label="Asset name" name="name" required maxLength={120} defaultValue={seed?.name ?? ""} placeholder="e.g. Split AC 1.5 Ton" />
            <div className="grid gap-4 sm:grid-cols-2">
              <SelectField
                label="Category"
                name="category_id"
                value={categoryId}
                onChange={(e) => {
                  setCategoryId(e.target.value);
                  setSubId("");
                  setPicked(null);
                }}
                options={[{ value: "", label: "Choose…" }, ...refs.categories.map((c) => ({ value: c.id, label: c.name }))]}
              />
              <SelectField
                label="Sub-category"
                name="sub_category_id"
                value={subId}
                onChange={(e) => {
                  setSubId(e.target.value);
                  setPicked(null);
                }}
                disabled={!categoryId}
                options={[{ value: "", label: categoryId ? "Choose…" : "Choose a category first" }, ...subs.map((s) => ({ value: s.id, label: s.name }))]}
                help="It decides the specifications and the PM templates."
              />
            </div>
            <SelectField
              label="SLA priority"
              name="sla_priority"
              defaultValue={seed?.slaPriority ?? ""}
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
                {photoError && <p className="text-xs font-medium text-danger">{photoError}</p>}
              </div>
            </div>
          </Group>

          <Group title="Make and model">
            <div className="grid gap-4 sm:grid-cols-3">
              <TextField label="Manufacturer" name="manufacturer" optional maxLength={80} defaultValue={seed?.manufacturer ?? ""} />
              <TextField label="Model" name="model" optional maxLength={80} defaultValue={seed?.model ?? ""} />
              <TextField label="Serial number" name="serial_no" optional maxLength={80} defaultValue={seed?.serialNo ?? ""} />
            </div>
          </Group>

          <Group title="Purchase">
            <div className="grid gap-4 sm:grid-cols-3">
              <TextField label="Price" name="price" optional inputMode="decimal" suffix={currencySymbol()} defaultValue={seed?.price ?? ""} />
              <DateField label="Purchase date" name="purchase_date" optional defaultValue={formatDate(seed?.purchaseDate)} timeZone={timeZone} />
              {installationLocked ? (
                <TextField label="Installation date" name="installation_date_locked" disabled value={formatDate(asset?.installationDate)} help="Locked once the asset exists." />
              ) : (
                <DateField label="Installation date" name="installation_date" optional timeZone={timeZone} help="Locked once saved. PM dates can start from it." />
              )}
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-1">
                <SelectField label="Bought from" name="purchased_from_select" value={purchasedFrom} onChange={(e) => setPurchasedFrom(e.target.value)} options={vendorOptions("Not recorded")} />
                {addVendorButton("purchase")}
              </div>
              <DateField
                label="Last serviced"
                name="last_serviced_on"
                optional
                defaultValue={formatDate(seed?.lastServicedOn)}
                timeZone={timeZone}
                help="For older assets: the first job counts from here, so it doesn't start overdue."
              />
            </div>
          </Group>

          <Group title="Who looks after it">
            <SelectField
              label="Assigned to"
              name="assigned_to"
              optional
              defaultValue={seed?.assignedTo ?? ""}
              options={[{ value: "", label: "No one" }, ...refs.people.map((p) => ({ value: p.id, label: `${p.name} · ${p.email}` }))]}
              className="sm:max-w-[420px]"
            />
            <TextField label="Note" name="notes" optional maxLength={1000} defaultValue={seed?.notes ?? ""} placeholder="Anything the next person should know" />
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
                onChange={(e) => setRoomId(e.target.value)}
                options={[{ value: "", label: buildingId ? "Choose…" : "Choose a building first" }, ...rooms.map((r) => ({ value: r.id, label: `${r.name} · ${r.code}` }))]}
              />
            </div>
            {buildingId && rooms.length === 0 && (
              <p className="text-small text-text-3">
                This building has no rooms yet. <Link href="/admin/locations/rooms">Add rooms in Locations</Link>.
              </p>
            )}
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
                    const start = asset && asset.subCategoryId === sub.id ? specInputValue(f, asset.specValues[f.key]) : "";
                    return f.type === "date" ? (
                      <DateField key={`${sub.id}-${f.key}`} label={f.label} name={`spec:${f.key}`} optional={!f.required} defaultValue={start} timeZone={timeZone} />
                    ) : (
                      <TextField
                        key={`${sub.id}-${f.key}`}
                        label={f.label}
                        name={`spec:${f.key}`}
                        optional={!f.required}
                        maxLength={200}
                        inputMode={f.type === "number" ? "decimal" : undefined}
                        suffix={f.unit ?? undefined}
                        defaultValue={start}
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
              <label className="flex items-center gap-2 text-[13.5px]">
                <input type="checkbox" checked={warranty.on} onChange={(e) => setWarranty((w) => ({ ...w, on: e.target.checked }))} className="accent-(--color-primary)" />
                It has a warranty
              </label>
              {warranty.on && (
                <>
                  <div className="grid gap-4 sm:grid-cols-3">
                    <SelectField
                      label="Kind"
                      name="w_kind"
                      value={warranty.kind}
                      onChange={(e) => setWarranty((w) => ({ ...w, kind: e.target.value as typeof w.kind }))}
                      options={[
                        { value: "warranty", label: KIND_LABEL.warranty },
                        { value: "extended_warranty", label: KIND_LABEL.extended_warranty },
                      ]}
                    />
                    <DateField label="From" name="w_starts" value={warranty.startsOn} onChange={(v) => setWarranty((w) => ({ ...w, startsOn: v }))} timeZone={timeZone} />
                    <DateField label="To" name="w_ends" value={warranty.endsOn} onChange={(v) => setWarranty((w) => ({ ...w, endsOn: v }))} timeZone={timeZone} />
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="flex flex-col gap-1">
                      <SelectField
                        label="Given by"
                        name="w_vendor"
                        optional
                        value={warranty.vendorId}
                        onChange={(e) => setWarranty((w) => ({ ...w, vendorId: e.target.value }))}
                        options={vendorOptions("The maker (not a vendor)")}
                      />
                      {addVendorButton("warranty")}
                    </div>
                    <TextField label="Warranty or card number" name="w_no" optional maxLength={60} value={warranty.contractNo} onChange={(e) => setWarranty((w) => ({ ...w, contractNo: e.target.value }))} />
                  </div>
                </>
              )}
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
                  onChange={(e) => setAmcExisting(e.target.value)}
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
                      <SelectField label="Serviced by" name="amc_vendor" value={amc.vendorId} onChange={(e) => setAmc((a) => ({ ...a, vendorId: e.target.value }))} options={vendorOptions("Choose…")} />
                      {addVendorButton("amc")}
                    </div>
                  </div>
                  <div className="grid gap-4 sm:grid-cols-3">
                    <DateField label="From" name="amc_starts" value={amc.startsOn} onChange={(v) => setAmc((a) => ({ ...a, startsOn: v }))} timeZone={timeZone} />
                    <DateField label="To" name="amc_ends" value={amc.endsOn} onChange={(v) => setAmc((a) => ({ ...a, endsOn: v }))} timeZone={timeZone} />
                    <TextField label="Contract number" name="amc_no" optional maxLength={60} value={amc.contractNo} onChange={(e) => setAmc((a) => ({ ...a, contractNo: e.target.value }))} />
                  </div>
                  <div className="grid gap-4 sm:grid-cols-3">
                    <TextField label="Cost" name="amc_cost" optional inputMode="decimal" suffix={currencySymbol()} value={amc.cost} onChange={(e) => setAmc((a) => ({ ...a, cost: e.target.value }))} />
                    <TextField label="Visits a year" name="amc_visits" optional inputMode="numeric" value={amc.visits} onChange={(e) => setAmc((a) => ({ ...a, visits: e.target.value }))} />
                  </div>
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
            ) : (
              kinds.map((kind) => {
                const list = templates.filter((t) => t.kind === kind);
                return (
                  <Group key={kind} title={kind === "pm" ? "Preventive maintenance (PM)" : "Inspections"}>
                    {list.length === 0 ? (
                      <p className="text-small text-text-3">No {kind === "pm" ? "PM" : "inspection"} checklists yet.</p>
                    ) : (
                      <div className="flex flex-col gap-1.5">
                        {list.map((t) => (
                          <label key={t.id} className="flex items-center gap-2 text-[13.5px]">
                            <input
                              type="checkbox"
                              checked={chosen.includes(t.id)}
                              onChange={(e) => setPicked((p) => (e.target.checked ? [...(p ?? []), t.id] : (p ?? []).filter((x) => x !== t.id)))}
                              className="accent-(--color-primary)"
                            />
                            <span>
                              {t.title}
                              {t.repeats && <span className="text-text-3"> · {REPEAT_LABEL[t.repeats as RepeatInterval] ?? t.repeats}</span>}
                              {sub?.templateIds.includes(t.id) && <span className="text-xs text-text-3"> (usual for {sub.name})</span>}
                            </span>
                          </label>
                        ))}
                      </div>
                    )}
                    <Button type="button" variant="ghost" size="sm" className="self-start" onClick={() => setTemplateKind(kind)}>
                      <Plus aria-hidden /> Create a {kind === "pm" ? "PM" : "inspection"} checklist
                    </Button>
                  </Group>
                );
              })
            )}
            {chosen.length > 0 && (
              <Group title="When the first one is due">
                <DateField
                  label="First due"
                  name="first_due"
                  value={firstDue}
                  onChange={setFirstDue}
                  timeZone={timeZone}
                  className="sm:max-w-60"
                  help="Each checklist then repeats on its own interval. Its first job waits to be assigned."
                />
              </Group>
            )}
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
              {uploads.length === 0 && libraryIds.length === 0 ? (
                <p className="text-small text-text-3">Invoice, user guide, warranty card: PDF, photos or Word, up to 25 MB each.</p>
              ) : (
                <ul className="flex flex-col divide-y divide-border rounded-sm border border-border">
                  {uploads.map((u) => (
                    <li key={u.key} className="flex flex-wrap items-center gap-2 px-3 py-2">
                      <FileText aria-hidden className="size-4 flex-none text-text-3" />
                      <input
                        aria-label={`Title for ${u.fileName}`}
                        value={u.title}
                        maxLength={120}
                        onChange={(e) => setUploads((l) => l.map((x) => (x.key === u.key ? { ...x, title: e.target.value } : x)))}
                        className={cn(inputClass, "h-8 min-w-40 flex-1")}
                      />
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
                  ))}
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
            <dl className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-2 text-cell max-sm:grid-cols-1">
              {summary.map((s) => (
                <div key={s.label} className="contents">
                  <dt className="text-text-3">{s.label}</dt>
                  <dd className="min-w-0 break-words max-sm:mb-1">{s.value}</dd>
                </div>
              ))}
            </dl>
            <p className="text-small text-text-3">
              {asset
                ? "Saving keeps the asset's number and QR code. Its warranty, AMC, schedules and documents are on its page."
                : "Saving gives the asset its AST- number and QR code, then records its warranty and AMC, starts its schedules and attaches its documents. The installation date is locked once saved."}
            </p>
          </Group>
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
            <Button
              type="submit"
              loading={pending}
              onClick={(e) => {
                const problems = check(steps[steps.length - 2]);
                setErrors(problems);
                if (problems.length) e.preventDefault();
              }}
            >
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
            if (vendorFor === "warranty") setWarranty((w) => ({ ...w, vendorId: v.id }));
            if (vendorFor === "amc") setAmc((a) => ({ ...a, vendorId: v.id }));
          }}
        />
      )}

      {templateKind && (
        <Dialog open onOpenChange={(o) => !o && setTemplateKind(null)}>
          <DialogContent size="lg">
            <DialogHeader>
              <DialogTitle className="text-card-title">New {templateKind === "pm" ? "PM" : "inspection"} checklist</DialogTitle>
              <DialogDescription>It is saved to Checklist templates and ticked for this asset.</DialogDescription>
            </DialogHeader>
            <TemplateEditor
              kind={templateKind}
              template={null}
              usedBy={[]}
              inline={{
                onCancel: () => setTemplateKind(null),
                onSaved: (t) => {
                  setTemplates((list) => [...list, { id: t.id, title: t.title, kind: t.kind === "pm" ? "pm" : "inspection", repeats: "" }]);
                  setPicked((p) => [...(p ?? []), t.id]);
                  setTemplateKind(null);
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
