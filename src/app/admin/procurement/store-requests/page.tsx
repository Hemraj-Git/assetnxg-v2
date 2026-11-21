import type { Metadata } from "next";
import { PageBody, PageHeader } from "@/components/shell/page-header";
import { requireStoreDesk } from "@/lib/auth";
import { isId } from "@/lib/form-actions";
import { MATERIAL_STATUS_LABEL, isOpenMaterialRequest, type MaterialStatus } from "@/lib/procurement";
import { loadMaterialRequest, loadMaterialRequests, type MaterialRequestRow } from "@/lib/store-server";
import { applyTableParams, formatCount, pageContaining, parseTableParams, type TableDefaults } from "@/lib/table-params";
import { StoreView, type StoreTab } from "./store-view";

export const metadata: Metadata = { title: "Store requests" };

const STORE_TABLE: TableDefaults = { sortable: ["code", "department", "needed", "status"], sort: "code", dir: "desc" };

const IN_VIEW: Record<Exclude<StoreTab, "all">, (s: MaterialStatus) => boolean> = {
  open: isOpenMaterialRequest,
  closed: (s) => s === "closed" || s === "cancelled",
};

const searchText = (r: MaterialRequestRow) => [r.code, r.departmentName, r.requesterName, r.purpose, MATERIAL_STATUS_LABEL[r.status]].join(" ");
const sortValue = (r: MaterialRequestRow, c: string) =>
  c === "code" ? r.createdAt : c === "department" ? r.departmentName : c === "needed" ? (r.neededBy ?? "9999") : c === "status" ? MATERIAL_STATUS_LABEL[r.status] : null;

// Store requests (06 §B 5.11, FL7): departments ask the store on the phone;
// the Store In-charge (or the Executive or Manager) gives from stock and
// closes them. Admins and the other procurement roles see them.
export default async function StoreRequestsPage({ searchParams }: PageProps<"/admin/procurement/store-requests">) {
  const { ctx, supabase, isStore, access } = await requireStoreDesk();
  const query = await searchParams;
  const all = await loadMaterialRequests(supabase, ctx.brand.id);
  const asked = typeof query.view === "string" ? query.view : "";
  const view: StoreTab = asked === "closed" || asked === "all" ? asked : "open";
  const filtered = view === "all" ? all : all.filter((r) => IN_VIEW[view](r.status));
  const fns = { searchText, sortValue };
  let params = parseTableParams(query, STORE_TABLE);
  const wanted = typeof query.open === "string" && isId(query.open) ? query.open : null;
  const page = wanted ? pageContaining(filtered, params, fns, (r) => r.id === wanted) : null;
  if (page) params = { ...params, page };
  const result = applyTableParams(filtered, params, fns);
  const open = wanted ? await loadMaterialRequest(supabase, ctx.brand.id, wanted) : null;
  const openCount = all.filter((r) => isOpenMaterialRequest(r.status)).length;

  return (
    <PageBody>
      <PageHeader
        title="Store requests"
        description={`${formatCount(openCount)} waiting for the store · ${formatCount(all.length)} in all. Staff ask for items from the store on the phone.`}
      />
      <StoreView
        rows={result.rows}
        total={result.total}
        params={{ ...params, page: result.page }}
        view={view}
        counts={{ open: openCount, closed: all.length - openCount, all: all.length }}
        open={open}
        timeZone={ctx.timeZone}
        isStore={isStore}
        sparesLink={access.admin}
      />
    </PageBody>
  );
}
