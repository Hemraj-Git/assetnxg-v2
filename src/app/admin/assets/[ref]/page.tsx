import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import Link from "next/link";
import { ChevronRight, Download, MapPin, Printer } from "lucide-react";
import { QrSvg } from "@/components/qr/labels";
import { BackLink, PageBody } from "@/components/shell/page-header";
import { buttonVariants } from "@/components/ui/button";
import { FormMessage } from "@/components/ui/field";
import { FlagToast } from "@/components/ui/notice-toast";
import { ASSET_STATUS_LABEL, assetAge, specDisplay } from "@/lib/assets";
import { requireAssetsView } from "@/lib/auth";
import { PRIORITY_LABEL } from "@/lib/categories";
import { formatDate, formatTime, todayIso } from "@/lib/dates";
import { currencySymbol, formatAmount } from "@/lib/money";
import { qrUrl } from "@/lib/qr";
import { requestOrigin } from "@/lib/request-origin";
import { AssetStatusChip } from "../asset-status";
import { loadAsset, loadAssetActivity, loadAssetRefs, type ActivityEntry } from "../data";
import { placeOf, refMaps } from "../rows";
import { loadContractRefs, loadContracts } from "../../contracts/data";
import { loadContractOptions, loadDocumentOptions, loadDocuments } from "../../documents/data";
import { LinkedDocuments } from "../../documents/linked-documents";
import { AssetSchedulesPanel } from "../../work-orders/asset-schedules-panel";
import { loadNotScheduled, loadSchedules } from "../../work-orders/schedule-data";
import { PENDING_ASSIGNMENT, WORK_KIND_LABEL, WORK_STATUS_LABEL } from "@/lib/work-orders";
import { AssetCoverPanel } from "./asset-cover-panel";
import { AssetPageActions } from "./asset-page-actions";

export const metadata: Metadata = { title: "Asset" };

const FIELD_NAMES: Record<string, string> = {
  name: "name",
  sub_category_id: "sub-category",
  room_id: "location",
  status: "status",
  sla_priority: "priority",
  manufacturer: "manufacturer",
  model: "model",
  serial_no: "serial number",
  price: "price",
  purchase_date: "purchase date",
  installation_date: "installation date",
  last_serviced_on: "last serviced date",
  purchased_from_id: "vendor",
  assigned_to: "assignee",
  spec_values: "specifications",
  notes: "note",
  retired_on: "retirement",
  retire_reason: "retirement reason",
  last_printed_at: "QR label print date",
};

// Canvas 1b · Asset page. Params are read at request time, inside the admin
// layout's <Suspense>.
export default async function AssetPage({ params, searchParams }: PageProps<"/admin/assets/[ref]">) {
  const [{ ref }, query] = await Promise.all([params, searchParams]);
  // Admins; read only for the people in the procurement flow (owner, 10-12-2026).
  const { ctx, supabase, canEdit } = await requireAssetsView();
  const [asset, refs] = await Promise.all([loadAsset(supabase, ctx.brand.id, ref), loadAssetRefs(supabase, ctx.brand.id)]);
  if (!asset) notFound();
  const [activity, contractRefs] = await Promise.all([
    canEdit ? loadAssetActivity(supabase, ctx.brand.id, asset.id) : Promise.resolve([] as ActivityEntry[]),
    loadContractRefs(supabase, ctx.brand.id),
  ]);
  const [contracts, contractOptions, library, qr, origin] = await Promise.all([
    loadContracts(supabase, ctx.brand.id, ctx.timeZone, contractRefs, { assetId: asset.id }),
    loadContractOptions(supabase, ctx.brand.id, contractRefs.vendors),
    loadDocumentOptions(supabase, ctx.brand.id),
    supabase.from("assets").select("qr_key, last_printed_at").eq("id", asset.id).eq("organization_id", ctx.brand.id).maybeSingle(),
    requestOrigin(),
  ]);
  const labelQs = new URLSearchParams({ kind: "asset", codes: asset.code }).toString();
  const maintenance = ctx.modules.includes("maintenance");
  const inspecting = ctx.modules.includes("inspections");
  const scheduling = maintenance || inspecting;
  const [schedules, notScheduledPm, notScheduledInsp] = scheduling
    ? await Promise.all([
        loadSchedules(supabase, ctx.brand.id, { assetId: asset.id }),
        maintenance ? loadNotScheduled(supabase, ctx.brand.id, todayIso(ctx.timeZone), { assetId: asset.id, kind: "pm" }) : [],
        inspecting ? loadNotScheduled(supabase, ctx.brand.id, todayIso(ctx.timeZone), { assetId: asset.id, kind: "inspection" }) : [],
      ])
    : [[], [], []];
  const notScheduled = [...notScheduledPm, ...notScheduledInsp];
  const [jobs] = maintenance
    ? await Promise.all([
        supabase
          .from("work_orders")
          .select("id, code, kind, title, status, due_on")
          .eq("organization_id", ctx.brand.id)
          .eq("asset_id", asset.id)
          .order("created_at", { ascending: false })
          .limit(15),
      ])
    : [{ data: [] }];
  const documents = await loadDocuments(
    supabase,
    ctx.brand.id,
    { assets: contractRefs.assets, contracts: contractOptions },
    { assetId: asset.id },
  );

  const maps = refMaps(refs);
  const { room, building, campus } = placeOf(maps, asset.roomId);
  const sub = maps.sub.get(asset.subCategoryId);
  const category = sub ? maps.category.get(sub.categoryId) : undefined;
  const vendor = asset.purchasedFromId ? maps.vendor.get(asset.purchasedFromId) : undefined;
  const person = asset.assignedTo ? maps.person.get(asset.assignedTo) : undefined;
  const today = todayIso(ctx.timeZone);
  const priority = asset.slaPriority ?? sub?.slaPriority ?? null;
  const age = assetAge(asset.installationDate ?? asset.purchaseDate, today);

  const specs = (sub?.fields ?? []).map((f) => ({ k: f.label, v: specDisplay(f, asset.specValues[f.key]) || "—" }));
  const photo = asset.photoPath ? await supabase.storage.from("asset-photos").createSignedUrl(asset.photoPath, 3600) : null;
  // Set up with the asset in the wizard but not done (each with its reason).
  const notDone = typeof query.notdone === "string" ? query.notdone.slice(0, 900).split(" · ").filter(Boolean) : [];

  return (
    <PageBody>
      <BackLink href="/admin/assets">Assets</BackLink>
      {query.added === "1" && <FlagToast flag="added" message={`${asset.code} created.`} />}
      {notDone.length > 0 && (
        <FormMessage tone="error">
          The asset is saved, but {notDone.length === 1 ? "this wasn't" : "these weren't"} done. Add {notDone.length === 1 ? "it" : "them"} below:{" "}
          {notDone.join(" · ")}
        </FormMessage>
      )}
      {query.saved === "1" && <FlagToast flag="saved" message="Saved." />}
      {asset.status === "retired" && (
        <FormMessage tone="error">
          Retired on {formatDate(asset.retiredOn)}
          {asset.retireReason ? `: ${asset.retireReason}` : ""}. It stays in reports with its history.
        </FormMessage>
      )}

      <div className="flex flex-wrap items-start justify-between gap-4">
        {photo?.data?.signedUrl && (
          // eslint-disable-next-line @next/next/no-img-element -- a private, short-lived signed link
          <img src={photo.data.signedUrl} alt={`${asset.name}`} className="size-24 flex-none rounded-md border border-border object-cover" />
        )}
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="id text-[13px] text-text-2">{asset.code}</span>
            <AssetStatusChip status={asset.status} />
          </div>
          <h1 className="text-page">{asset.name}</h1>
          <nav aria-label="Location" className="flex flex-wrap items-center gap-1 text-small text-text-2">
            <MapPin aria-hidden className="size-3.5 flex-none" />
            {[campus?.name, building?.name, room?.name].filter(Boolean).map((p, i) => (
              <span key={i} className="flex items-center gap-1">
                {i > 0 && <ChevronRight aria-hidden className="size-3.5 text-text-3" />}
                {p}
              </span>
            ))}
            <span className="text-text-3">· {[category?.name, sub?.name].filter(Boolean).join(" › ")}</span>
          </nav>
        </div>
        {canEdit && <AssetPageActions asset={{ id: asset.id, code: asset.code, name: asset.name, status: asset.status }} />}
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi label="Age" value={age || "—"} note={asset.installationDate ? `installed ${formatDate(asset.installationDate)}` : asset.purchaseDate ? `bought ${formatDate(asset.purchaseDate)}` : "no dates recorded"} />
        <Kpi label="SLA priority" value={priority ? PRIORITY_LABEL[priority] : "—"} note={asset.slaPriority ? "set on this asset" : sub?.slaPriority ? "from the sub-category" : "requester chooses"} />
        <Kpi label="Price" value={asset.price !== null ? `${currencySymbol()} ${formatAmount(asset.price)}` : "—"} note={vendor ? `from ${vendor.name}` : "vendor not recorded"} />
        <Kpi label="Assigned to" value={person?.name ?? "No one"} note={person?.email ?? ""} />
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="flex min-w-0 flex-col gap-4">
          <Panel title="Basic information">
            <Facts
              items={[
                { k: "Manufacturer", v: asset.manufacturer ?? "—" },
                { k: "Model", v: asset.model ?? "—" },
                { k: "Serial number", v: asset.serialNo ? <span className="font-mono text-[12.5px]">{asset.serialNo}</span> : "—" },
                { k: "Status", v: ASSET_STATUS_LABEL[asset.status] },
                { k: "Note", v: asset.notes ?? "—" },
              ]}
            />
          </Panel>
          <Panel title="Purchase">
            <Facts
              items={[
                { k: "Purchase date", v: formatDate(asset.purchaseDate) || "—" },
                { k: "Installation date", v: asset.installationDate ? `${formatDate(asset.installationDate)} · locked` : "—" },
                { k: "Last serviced", v: formatDate(asset.lastServicedOn) || "—" },
                { k: "Bought from", v: vendor ? `${vendor.name} · ${vendor.code}` : "—" },
              ]}
            />
          </Panel>
          <Panel title={`Specifications${sub ? ` · from ${[category?.name, sub.name].filter(Boolean).join(" › ")}` : ""}`}>
            {specs.length ? <Facts items={specs} /> : <p className="text-small text-text-3">This sub-category has no extra fields.</p>}
          </Panel>
          {canEdit && (
            <Panel title="Activity">
              <ActivityList entries={activity} people={maps.person} timeZone={ctx.timeZone} />
            </Panel>
          )}
        </div>

        <div className="flex flex-col gap-4">
          <AssetCoverPanel assetId={asset.id} contracts={contracts} refs={contractRefs} today={today} readOnly={!canEdit} />
          <Panel title={`Documents${documents.length ? ` (${documents.length})` : ""}`}>
            <LinkedDocuments
              target={{ kind: "asset", id: asset.id, label: `${asset.code} · ${asset.name}` }}
              documents={documents}
              library={library}
              readOnly={!canEdit}
            />
          </Panel>
          {scheduling && (
            <Panel title="PM and inspection schedules">
              <AssetSchedulesPanel schedules={schedules} notScheduled={notScheduled} today={today} retired={asset.status === "retired"} readOnly={!canEdit} />
            </Panel>
          )}
          {maintenance && (
            <Panel title="Recent jobs">
              {(jobs.data ?? []).length === 0 ? (
                <p className="text-small text-text-3">No jobs yet.</p>
              ) : (
                <ul className="flex flex-col">
                  {(jobs.data ?? []).map((j) => (
                    <li key={j.id} className="flex flex-col border-b border-border py-2 last:border-b-0">
                      <span className="truncate text-cell font-medium">{j.title}</span>
                      <span className="text-small text-text-3">
                        {j.code ?? PENDING_ASSIGNMENT} · {WORK_KIND_LABEL[j.kind]} · {WORK_STATUS_LABEL[j.status]} · due {formatDate(j.due_on)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          )}
          <Panel title="QR code">
            {qr.data ? (
              <div className="flex items-start gap-4">
                <div className="flex-none rounded-sm border border-border bg-white p-1">
                  <QrSvg text={qrUrl(origin, qr.data.qr_key)} sizeMm={26} title={`QR code for ${asset.code}`} />
                </div>
                <div className="flex min-w-0 flex-col gap-2">
                  <p className="text-small text-text-2">
                    {qr.data.last_printed_at
                      ? `Label last printed ${formatDate(qr.data.last_printed_at, ctx.timeZone)}.`
                      : "Label never printed."}{" "}
                    The code never changes, so old labels keep working.
                  </p>
                  {canEdit && (
                  <div className="flex flex-wrap gap-2">
                    <Link href={`/print/qr?${labelQs}`} className={buttonVariants({ variant: "secondary", size: "sm" })}>
                      <Printer aria-hidden /> Print label
                    </Link>
                    <a href={`/print/qr/pdf?${labelQs}`} className={buttonVariants({ variant: "ghost", size: "sm" })}>
                      <Download aria-hidden /> PDF
                    </a>
                  </div>
                  )}
                </div>
              </div>
            ) : (
              <p className="text-small text-text-3">The QR code couldn&apos;t be loaded. Refresh the page.</p>
            )}
          </Panel>
        </div>
      </div>
    </PageBody>
  );
}

function Kpi({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div className="flex flex-col gap-1 rounded-md border border-border bg-surface px-4 py-3">
      <span className="text-xs font-medium text-text-3 uppercase">{label}</span>
      <span className="text-[20px] leading-7 font-semibold tabular-nums">{value}</span>
      {note && <span className="truncate text-small text-text-3">{note}</span>}
    </div>
  );
}

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3 rounded-md border border-border bg-surface p-5 max-sm:p-4">
      <h2 className="text-card-title">{title}</h2>
      {children}
    </section>
  );
}

function Facts({ items }: { items: { k: string; v: ReactNode }[] }) {
  return (
    <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
      {items.map((i) => (
        <div key={i.k} className="flex min-w-0 flex-col gap-0.5">
          <dt className="text-xs text-text-3">{i.k}</dt>
          <dd className="break-words text-cell">{i.v}</dd>
        </div>
      ))}
    </dl>
  );
}

function ActivityList({
  entries,
  people,
  timeZone,
}: {
  entries: ActivityEntry[];
  people: Map<string, { name: string }>;
  timeZone: string;
}) {
  if (entries.length === 0) return <p className="text-small text-text-3">No changes recorded yet.</p>;
  return (
    <ol className="flex flex-col">
      {entries.map((e, i) => {
        const who = e.actorId ? (people.get(e.actorId)?.name ?? "Someone") : "AssetNXG";
        const what =
          e.action === "insert"
            ? "Added the asset"
            : e.changed.length === 1 && e.changed[0] === "last_printed_at"
              ? "Printed the QR label"
            : e.changed.includes("status") && e.status
              ? `Changed the status to ${ASSET_STATUS_LABEL[e.status]}${e.changed.length > 2 ? " and other details" : ""}`
              : e.changed.length
                ? `Changed the ${e.changed.map((c) => FIELD_NAMES[c] ?? c.replace(/_/g, " ")).slice(0, 4).join(", ")}${e.changed.length > 4 ? "…" : ""}`
                : "Saved without changes";
        return (
          <li key={i} className="flex gap-3 border-b border-border py-2 last:border-b-0">
            <span className="w-28 flex-none text-small text-text-3 tabular-nums">
              {formatDate(e.at, timeZone)} {formatTime(e.at, timeZone)}
            </span>
            <span className="text-cell">
              {what} <span className="text-text-3">· {who}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}
