import "server-only";

import { betaZodTool } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { CONTRACT_STATE_LABEL, KIND_LABEL, contractState } from "@/lib/contracts";
import { daysBetween, formatDate } from "@/lib/dates";
import { INSPECTION_STATUS_LABEL, RESULT_LABEL } from "@/lib/inspections";
import { ASSET_STATUS_LABEL } from "@/lib/assets";
import { loadInvoices } from "@/lib/invoices-server";
import type { AppModule } from "@/lib/modules";
import { notificationHref } from "@/lib/notifications";
import { loadPeopleNames } from "@/lib/people-names";
import { INVOICE_STATUS_LABEL, MATERIAL_STATUS_LABEL, PO_STATUS_LABEL, REQUISITION_STATUS_LABEL, isOpenMaterialRequest, isOpenPo } from "@/lib/procurement";
import { loadPurchaseOrders } from "@/lib/purchase-orders-server";
import { loadRequisitions } from "@/lib/requisitions-server";
import { ROLE_LABELS } from "@/lib/roles";
import { REQUEST_KIND_LABEL, REQUEST_STATUS_LABEL } from "@/lib/service-requests";
import { STOCK_STATE_LABEL, stockState } from "@/lib/spares";
import { loadMaterialRequests } from "@/lib/store-server";
import type { createClient } from "@/lib/supabase/server";
import { WORK_KIND_LABEL, WORK_STATUS_LABEL } from "@/lib/work-orders";

// Read tools for "Ask AssetNXG" (06 §C). Every query runs with the signed-in
// person's own Supabase session for this client, so RLS limits the assistant
// to exactly what they may see. Results are compact JSON with dates already
// DD-MM-YYYY and a `link` to open each record; internal ids stay out.

type Supabase = Awaited<ReturnType<typeof createClient>>;

export type ToolContext = {
  supabase: Supabase;
  orgId: string;
  modules: readonly AppModule[];
  timeZone: string;
  /** Today in the client's time zone, YYYY-MM-DD. */
  today: string;
};

/** What the chat shows while a tool runs. */
export const TOOL_LABEL: Record<string, string> = {
  find_records: "Searching",
  list_work_orders: "Looking at work orders",
  list_service_requests: "Looking at service requests",
  list_inspections: "Looking at inspections",
  asset_details: "Reading the asset's history",
  contracts_ending: "Checking warranties and AMCs",
  stock_levels: "Checking stock",
  procurement_status: "Checking procurement",
  summary: "Adding up the numbers",
};

const out = (data: unknown) => JSON.stringify(data);
const day = (d: string | null | undefined) => (d ? formatDate(d) : null);
const plusDays = (iso: string, n: number) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
// Search text goes inside a PostgREST or() filter: keep letters, digits,
// spaces and a few safe marks only.
const clean = (q: string) => q.replace(/[^\p{L}\p{N}\s\-./#]/gu, " ").trim().slice(0, 80);
const limitOf = (n: number | undefined, max = 25) => Math.min(Math.max(n ?? 15, 1), max);
const ON = (ctx: ToolContext, m: AppModule) => ctx.modules.includes(m);
const notOn = (what: string) => out({ note: `${what} isn't switched on for this organisation.` });

async function placeNames(ctx: ToolContext, roomIds: (string | null)[]) {
  const ids = [...new Set(roomIds.filter((x): x is string => Boolean(x)))];
  if (!ids.length) return new Map<string, string>();
  const { data: rooms } = await ctx.supabase.from("rooms").select("id, name, floor, building_id").in("id", ids);
  const bIds = [...new Set((rooms ?? []).map((r) => r.building_id))];
  const { data: blds } = bIds.length ? await ctx.supabase.from("buildings").select("id, name").in("id", bIds) : { data: [] };
  const b = new Map((blds ?? []).map((x) => [x.id, x.name]));
  return new Map((rooms ?? []).map((r) => [r.id, [r.name, b.get(r.building_id)].filter(Boolean).join(", ")]));
}

async function assetCodes(ctx: ToolContext, ids: (string | null)[]) {
  const unique = [...new Set(ids.filter((x): x is string => Boolean(x)))];
  if (!unique.length) return new Map<string, { code: string; name: string }>();
  const { data } = await ctx.supabase.from("assets").select("id, code, name").in("id", unique);
  return new Map((data ?? []).map((a) => [a.id, { code: a.code, name: a.name }]));
}

export function assistantTools(ctx: ToolContext) {
  const { supabase, orgId, today } = ctx;

  const findRecords = betaZodTool({
    name: "find_records",
    description:
      "Find assets, rooms, people, vendors, spares (store items) or departments by name, number or serial. Use it to resolve a name the person mentions before asking about it.",
    inputSchema: z.object({
      kind: z.enum(["asset", "room", "person", "vendor", "spare", "department"]),
      query: z.string().min(1).max(100).describe("Words or a number to look for, e.g. 'chiller', 'AST-0042', 'Block A'"),
      limit: z.number().int().min(1).max(25).optional(),
    }),
    eager_input_streaming: true,
    run: async ({ kind, query, limit }) => {
      const q = clean(query);
      if (!q) return out({ items: [] });
      const n = limitOf(limit);
      const like = `%${q}%`;
      if (kind === "asset") {
        const { data } = await supabase
          .from("assets")
          .select("id, code, name, status, room_id, manufacturer, model, serial_no")
          .eq("organization_id", orgId)
          .or(`code.ilike.${like},name.ilike.${like},serial_no.ilike.${like},model.ilike.${like}`)
          .limit(n);
        const places = await placeNames(ctx, (data ?? []).map((a) => a.room_id));
        return out({
          items: (data ?? []).map((a) => ({
            code: a.code,
            name: a.name,
            status: ASSET_STATUS_LABEL[a.status],
            where: a.room_id ? places.get(a.room_id) : null,
            make: [a.manufacturer, a.model].filter(Boolean).join(" ") || null,
            link: notificationHref("assets", a.id),
          })),
        });
      }
      if (kind === "room") {
        const { data } = await supabase.from("rooms").select("id, code, name, floor, building_id, status").eq("organization_id", orgId).or(`code.ilike.${like},name.ilike.${like}`).limit(n);
        const places = await placeNames(ctx, (data ?? []).map((r) => r.id));
        return out({ items: (data ?? []).map((r) => ({ code: r.code, place: places.get(r.id), floor: r.floor, status: r.status, link: notificationHref("rooms", r.id) })) });
      }
      if (kind === "person") {
        const [{ data }, depts] = await Promise.all([
          supabase.from("memberships").select("user_id, roles, department_id, profile:profiles!memberships_user_id_fkey(full_name, email, is_support)").eq("organization_id", orgId),
          supabase.from("departments").select("id, name").eq("organization_id", orgId),
        ]);
        const dept = new Map((depts.data ?? []).map((d) => [d.id, d.name]));
        const needle = q.toLowerCase();
        const items = (data ?? [])
          .filter((m) => m.profile && !m.profile.is_support)
          .filter((m) => `${m.profile?.full_name ?? ""} ${m.profile?.email ?? ""}`.toLowerCase().includes(needle))
          .slice(0, n)
          .map((m) => ({
            name: m.profile?.full_name || m.profile?.email,
            roles: m.roles.map((r) => ROLE_LABELS[r]).join(", "),
            department: m.department_id ? (dept.get(m.department_id) ?? null) : null,
          }));
        return out({ items });
      }
      if (kind === "vendor") {
        const { data } = await supabase.from("vendors").select("id, code, name, contact_person, phone").eq("organization_id", orgId).or(`code.ilike.${like},name.ilike.${like}`).limit(n);
        return out({ items: (data ?? []).map((v) => ({ code: v.code, name: v.name, contact: [v.contact_person, v.phone].filter(Boolean).join(" · ") || null, link: `/admin/vendors?open=${v.id}` })) });
      }
      if (kind === "spare") {
        if (!ON(ctx, "spares")) return notOn("Spares & inventory");
        const { data } = await supabase.from("spares").select("id, code, name, quantity, min_stock").eq("organization_id", orgId).or(`code.ilike.${like},name.ilike.${like},part_no.ilike.${like}`).limit(n);
        return out({ items: (data ?? []).map((s) => ({ code: s.code, name: s.name, inStock: s.quantity, state: STOCK_STATE_LABEL[stockState(s.quantity, s.min_stock)], link: `/admin/spares/${s.code}` })) });
      }
      const { data } = await supabase.from("departments").select("id, name, head_user_id").eq("organization_id", orgId).ilike("name", like).limit(n);
      const names = await loadPeopleNames(supabase, (data ?? []).map((d) => d.head_user_id));
      return out({ items: (data ?? []).map((d) => ({ name: d.name, head: d.head_user_id ? names.get(d.head_user_id) : null })) });
    },
  });

  const listWorkOrders = betaZodTool({
    name: "list_work_orders",
    description: "List maintenance and housekeeping work orders (jobs): open, overdue, unassigned, due in the next 7 days, completed in the last 30 days, or all; optionally one kind or one asset.",
    inputSchema: z.object({
      view: z.enum(["open", "overdue", "unassigned", "due_this_week", "completed_recently", "all"]),
      kind: z.enum(["preventive", "corrective", "housekeeping"]).optional(),
      asset_code: z.string().max(40).optional(),
      limit: z.number().int().min(1).max(50).optional(),
    }),
    eager_input_streaming: true,
    run: async ({ view, kind, asset_code, limit }) => {
      if (!ON(ctx, "maintenance") && !ON(ctx, "housekeeping")) return notOn("Work orders");
      let q = supabase
        .from("work_orders")
        .select("id, code, title, kind, status, priority, due_on, assigned_to, asset_id, room_id, completed_at", { count: "exact" })
        .eq("organization_id", orgId);
      if (kind) q = q.eq("kind", kind);
      if (asset_code) {
        const { data: a } = await supabase.from("assets").select("id").eq("organization_id", orgId).ilike("code", clean(asset_code)).maybeSingle();
        if (!a) return out({ note: `No asset numbered ${asset_code}.` });
        q = q.eq("asset_id", a.id);
      }
      if (view === "completed_recently") {
        q = q.eq("status", "completed").gte("completed_at", `${plusDays(today, -30)}T00:00:00Z`).order("completed_at", { ascending: false });
      } else if (view !== "all") {
        q = q.in("status", ["scheduled", "in_progress"]).order("due_on", { ascending: true });
        if (view === "overdue") q = q.lt("due_on", today);
        if (view === "unassigned") q = q.is("assigned_to", null);
        if (view === "due_this_week") q = q.gte("due_on", today).lte("due_on", plusDays(today, 7));
      } else {
        q = q.order("created_at", { ascending: false });
      }
      const { data, count, error } = await q.limit(limitOf(limit, 50));
      if (error) return out({ error: "Could not read work orders." });
      const rows = data ?? [];
      const [names, assets, places] = await Promise.all([
        loadPeopleNames(supabase, rows.map((w) => w.assigned_to)),
        assetCodes(ctx, rows.map((w) => w.asset_id)),
        placeNames(ctx, rows.map((w) => w.room_id)),
      ]);
      return out({
        total: count ?? rows.length,
        shown: rows.length,
        items: rows.map((w) => ({
          code: w.code,
          title: w.title,
          kind: WORK_KIND_LABEL[w.kind],
          status: WORK_STATUS_LABEL[w.status],
          priority: w.priority,
          due: day(w.due_on),
          overdue: (w.status === "scheduled" || w.status === "in_progress") && w.due_on < today ? `${daysBetween(w.due_on, today)} days` : undefined,
          assignedTo: w.assigned_to ? names.get(w.assigned_to) : "Not assigned",
          asset: w.asset_id ? assets.get(w.asset_id)?.code : undefined,
          where: w.room_id ? places.get(w.room_id) : undefined,
          completed: w.completed_at ? formatDate(w.completed_at, ctx.timeZone) : undefined,
          link: notificationHref("work_orders", w.id),
        })),
      });
    },
  });

  const listRequests = betaZodTool({
    name: "list_service_requests",
    description: "List service requests (complaints raised by staff and guests): active, past their SLA due time, resolved, closed in the last 30 days, or all; optionally one kind.",
    inputSchema: z.object({
      view: z.enum(["active", "overdue", "resolved", "closed_recently", "all"]),
      kind: z.enum(["maintenance", "housekeeping", "cleaning", "it_support", "general"]).optional(),
      limit: z.number().int().min(1).max(50).optional(),
    }),
    eager_input_streaming: true,
    run: async ({ view, kind, limit }) => {
      if (!ON(ctx, "maintenance") && !ON(ctx, "housekeeping")) return notOn("Service requests");
      let q = supabase
        .from("service_requests")
        .select("id, code, title, kind, status, priority, due_at, requester_name, room_id, asset_id, created_at, closed_at", { count: "exact" })
        .eq("organization_id", orgId);
      if (kind) q = q.eq("kind", kind);
      if (view === "active" || view === "overdue") q = q.in("status", ["open", "in_progress"]).order("due_at", { ascending: true });
      if (view === "overdue") q = q.lt("due_at", new Date().toISOString());
      if (view === "resolved") q = q.eq("status", "resolved").order("created_at", { ascending: false });
      if (view === "closed_recently") q = q.eq("status", "closed").gte("closed_at", `${plusDays(today, -30)}T00:00:00Z`).order("closed_at", { ascending: false });
      if (view === "all") q = q.order("created_at", { ascending: false });
      const { data, count, error } = await q.limit(limitOf(limit, 50));
      if (error) return out({ error: "Could not read service requests." });
      const rows = data ?? [];
      const places = await placeNames(ctx, rows.map((r) => r.room_id));
      const now = Date.now();
      return out({
        total: count ?? rows.length,
        shown: rows.length,
        items: rows.map((r) => ({
          code: r.code,
          title: r.title,
          kind: REQUEST_KIND_LABEL[r.kind],
          status: REQUEST_STATUS_LABEL[r.status],
          priority: r.priority,
          raised: formatDate(r.created_at, ctx.timeZone),
          by: r.requester_name,
          where: r.room_id ? places.get(r.room_id) : undefined,
          dueBy: r.due_at ? formatDate(r.due_at, ctx.timeZone) : undefined,
          pastSla: (r.status === "open" || r.status === "in_progress") && r.due_at && new Date(r.due_at).getTime() < now ? true : undefined,
          link: notificationHref("service_requests", r.id),
        })),
      });
    },
  });

  const listInspections = betaZodTool({
    name: "list_inspections",
    description: "List inspections: due in the next 7 days, overdue, failed in the last 90 days, completed in the last 30 days, or all.",
    inputSchema: z.object({
      view: z.enum(["due", "overdue", "failed", "completed_recently", "all"]),
      limit: z.number().int().min(1).max(50).optional(),
    }),
    eager_input_streaming: true,
    run: async ({ view, limit }) => {
      if (!ON(ctx, "inspections")) return notOn("Inspections");
      let q = supabase
        .from("inspections")
        .select("id, code, title, status, result, due_on, assigned_to, asset_id, room_id, completed_at", { count: "exact" })
        .eq("organization_id", orgId);
      if (view === "due") q = q.in("status", ["scheduled", "in_progress"]).lte("due_on", plusDays(today, 7)).order("due_on");
      if (view === "overdue") q = q.in("status", ["scheduled", "in_progress"]).lt("due_on", today).order("due_on");
      if (view === "failed") q = q.eq("result", "fail").gte("completed_at", `${plusDays(today, -90)}T00:00:00Z`).order("completed_at", { ascending: false });
      if (view === "completed_recently") q = q.eq("status", "completed").gte("completed_at", `${plusDays(today, -30)}T00:00:00Z`).order("completed_at", { ascending: false });
      if (view === "all") q = q.order("due_on", { ascending: false });
      const { data, count, error } = await q.limit(limitOf(limit, 50));
      if (error) return out({ error: "Could not read inspections." });
      const rows = data ?? [];
      const [names, assets, places] = await Promise.all([
        loadPeopleNames(supabase, rows.map((i) => i.assigned_to)),
        assetCodes(ctx, rows.map((i) => i.asset_id)),
        placeNames(ctx, rows.map((i) => i.room_id)),
      ]);
      return out({
        total: count ?? rows.length,
        shown: rows.length,
        items: rows.map((i) => ({
          code: i.code,
          title: i.title,
          status: INSPECTION_STATUS_LABEL[i.status],
          result: i.result ? RESULT_LABEL[i.result] : undefined,
          due: day(i.due_on),
          assignedTo: i.assigned_to ? names.get(i.assigned_to) : "Not assigned",
          asset: i.asset_id ? assets.get(i.asset_id)?.code : undefined,
          where: i.room_id ? places.get(i.room_id) : undefined,
          completed: i.completed_at ? formatDate(i.completed_at, ctx.timeZone) : undefined,
          link: notificationHref("inspections", i.id),
        })),
      });
    },
  });

  const assetDetails = betaZodTool({
    name: "asset_details",
    description: "One asset in full: where it is, status, make, dates, who it is assigned to, its warranty and AMC contracts, recent work orders and inspections.",
    inputSchema: z.object({ code: z.string().min(1).max(40).describe("The asset number, e.g. AST-0042 (use find_records first if you only have a name)") }),
    eager_input_streaming: true,
    run: async ({ code }) => {
      const { data: a } = await supabase
        .from("assets")
        .select("id, code, name, status, room_id, sub_category_id, manufacturer, model, serial_no, purchase_date, installation_date, last_serviced_on, assigned_to, retired_on, retire_reason")
        .eq("organization_id", orgId)
        .ilike("code", clean(code))
        .maybeSingle();
      if (!a) return out({ note: `No asset numbered ${code} that you can see.` });
      const [places, sub, names, wos, insps, cons] = await Promise.all([
        placeNames(ctx, [a.room_id]),
        a.sub_category_id ? supabase.from("sub_categories").select("name").eq("id", a.sub_category_id).maybeSingle() : Promise.resolve({ data: null }),
        loadPeopleNames(supabase, [a.assigned_to]),
        supabase.from("work_orders").select("id, code, title, kind, status, due_on, completed_at").eq("asset_id", a.id).order("created_at", { ascending: false }).limit(10),
        supabase.from("inspections").select("id, code, title, status, result, due_on, completed_at").eq("asset_id", a.id).order("due_on", { ascending: false }).limit(5),
        supabase.from("contracts").select("id, code, kind, vendor_id, starts_on, ends_on, not_renewing").eq("organization_id", orgId).contains("asset_ids", [a.id]).order("ends_on", { ascending: false }),
      ]);
      const contracts = cons.data ?? [];
      const vendorIds = [...new Set(contracts.map((c) => c.vendor_id).filter((x): x is string => Boolean(x)))];
      const { data: vendors } = vendorIds.length ? await supabase.from("vendors").select("id, name").in("id", vendorIds) : { data: [] };
      const vendor = new Map((vendors ?? []).map((v) => [v.id, v.name]));
      const renewed = new Set<string>();
      if (contracts.length) {
        const { data: next } = await supabase.from("contracts").select("renewed_from_id").in("renewed_from_id", contracts.map((c) => c.id));
        for (const r of next ?? []) if (r.renewed_from_id) renewed.add(r.renewed_from_id);
      }
      return out({
        code: a.code,
        name: a.name,
        status: ASSET_STATUS_LABEL[a.status],
        type: sub.data?.name ?? null,
        where: a.room_id ? places.get(a.room_id) : null,
        make: [a.manufacturer, a.model].filter(Boolean).join(" ") || null,
        serial: a.serial_no,
        purchased: day(a.purchase_date),
        installed: day(a.installation_date),
        lastServiced: day(a.last_serviced_on),
        assignedTo: a.assigned_to ? names.get(a.assigned_to) : null,
        retired: a.retired_on ? `${day(a.retired_on)}${a.retire_reason ? ` (${a.retire_reason})` : ""}` : undefined,
        link: notificationHref("assets", a.id),
        contracts: contracts.map((c) => ({
          code: c.code,
          kind: KIND_LABEL[c.kind],
          vendor: c.vendor_id ? vendor.get(c.vendor_id) : null,
          from: day(c.starts_on),
          to: day(c.ends_on),
          state: CONTRACT_STATE_LABEL[contractState({ startsOn: c.starts_on, endsOn: c.ends_on, notRenewing: c.not_renewing, renewed: renewed.has(c.id) }, today).state],
          link: notificationHref("contracts", c.id),
        })),
        workOrders: (wos.data ?? []).map((w) => ({ code: w.code, title: w.title, kind: WORK_KIND_LABEL[w.kind], status: WORK_STATUS_LABEL[w.status], due: day(w.due_on), link: notificationHref("work_orders", w.id) })),
        inspections: (insps.data ?? []).map((i) => ({ code: i.code, title: i.title, status: INSPECTION_STATUS_LABEL[i.status], result: i.result ? RESULT_LABEL[i.result] : undefined, due: day(i.due_on), link: notificationHref("inspections", i.id) })),
      });
    },
  });

  const contractsEnding = betaZodTool({
    name: "contracts_ending",
    description: "Warranty and AMC contracts that end within the next N days (default 60), with vendor and how many assets each covers; optionally those that already ended in the last 30 days.",
    inputSchema: z.object({
      within_days: z.number().int().min(1).max(365).optional(),
      include_recently_ended: z.boolean().optional(),
    }),
    eager_input_streaming: true,
    run: async ({ within_days, include_recently_ended }) => {
      const from = include_recently_ended ? plusDays(today, -30) : today;
      const { data, error } = await supabase
        .from("contracts")
        .select("id, code, kind, vendor_id, contract_no, starts_on, ends_on, not_renewing, asset_ids")
        .eq("organization_id", orgId)
        .gte("ends_on", from)
        .lte("ends_on", plusDays(today, within_days ?? 60))
        .order("ends_on")
        .limit(100);
      if (error) return out({ error: "Could not read contracts." });
      const rows = data ?? [];
      const vendorIds = [...new Set(rows.map((c) => c.vendor_id).filter((x): x is string => Boolean(x)))];
      const [{ data: vendors }, { data: next }] = await Promise.all([
        vendorIds.length ? supabase.from("vendors").select("id, name").in("id", vendorIds) : Promise.resolve({ data: [] as { id: string; name: string }[] }),
        rows.length ? supabase.from("contracts").select("renewed_from_id").in("renewed_from_id", rows.map((c) => c.id)) : Promise.resolve({ data: [] as { renewed_from_id: string | null }[] }),
      ]);
      const vendor = new Map((vendors ?? []).map((v) => [v.id, v.name]));
      const renewed = new Set((next ?? []).map((r) => r.renewed_from_id));
      return out({
        items: rows.map((c) => ({
          code: c.code,
          kind: KIND_LABEL[c.kind],
          vendor: c.vendor_id ? vendor.get(c.vendor_id) : null,
          theirNo: c.contract_no,
          ends: day(c.ends_on),
          daysLeft: daysBetween(today, c.ends_on),
          assets: c.asset_ids.length,
          state: CONTRACT_STATE_LABEL[contractState({ startsOn: c.starts_on, endsOn: c.ends_on, notRenewing: c.not_renewing, renewed: renewed.has(c.id) }, today).state],
          link: notificationHref("contracts", c.id),
        })),
      });
    },
  });

  const stockLevels = betaZodTool({
    name: "stock_levels",
    description: "Store stock (spares): what is out of stock or low against its minimum, or the level of items matching a search.",
    inputSchema: z.object({
      low_only: z.boolean().optional().describe("Only items out of stock or at/below their minimum"),
      query: z.string().max(80).optional(),
      limit: z.number().int().min(1).max(50).optional(),
    }),
    eager_input_streaming: true,
    run: async ({ low_only, query, limit }) => {
      if (!ON(ctx, "spares")) return notOn("Spares & inventory");
      let q = supabase.from("spares").select("id, code, name, quantity, min_stock").eq("organization_id", orgId).order("quantity").limit(2000);
      const s = query ? clean(query) : "";
      if (s) q = q.or(`code.ilike.%${s}%,name.ilike.%${s}%,part_no.ilike.%${s}%`);
      const { data, error } = await q;
      if (error) return out({ error: "Could not read stock." });
      const rows = (data ?? []).map((x) => ({ ...x, state: stockState(x.quantity, x.min_stock) })).filter((x) => !low_only || x.state !== "ok");
      return out({
        total: rows.length,
        items: rows.slice(0, limitOf(limit, 50)).map((x) => ({ code: x.code, name: x.name, inStock: x.quantity, minimum: x.min_stock, state: STOCK_STATE_LABEL[x.state], link: `/admin/spares/${x.code}` })),
      });
    },
  });

  const procurementStatus = betaZodTool({
    name: "procurement_status",
    description: "Procurement records: requisitions (purchase requests), purchase orders, vendor invoices, or store requests; open ones by default, optionally matching a search.",
    inputSchema: z.object({
      kind: z.enum(["requisitions", "purchase_orders", "invoices", "store_requests"]),
      open_only: z.boolean().optional(),
      query: z.string().max(80).optional(),
      limit: z.number().int().min(1).max(50).optional(),
    }),
    eager_input_streaming: true,
    run: async ({ kind, open_only, query, limit }) => {
      if (!ON(ctx, "procurement")) return notOn("Procurement");
      const openOnly = open_only ?? true;
      const needle = (query ?? "").toLowerCase().trim();
      const n = limitOf(limit, 50);
      const pick = <T,>(rows: T[], text: (r: T) => string) => rows.filter((r) => !needle || text(r).toLowerCase().includes(needle));
      if (kind === "requisitions") {
        const rows = pick(await loadRequisitions(supabase, orgId), (r) => `${r.code} ${r.title} ${r.departmentName} ${r.requesterName}`).filter(
          (r) => !openOnly || !["ordered", "rejected", "cancelled"].includes(r.status),
        );
        return out({
          total: rows.length,
          items: rows.slice(0, n).map((r) => ({ code: r.code, title: r.title, department: r.departmentName, by: r.requesterName, status: REQUISITION_STATUS_LABEL[r.status], waitingOn: r.currentStep ?? undefined, estimate: r.estimatedTotal, raised: formatDate(r.createdAt, ctx.timeZone), link: notificationHref("requisitions", r.id) })),
        });
      }
      if (kind === "purchase_orders") {
        const rows = pick(await loadPurchaseOrders(supabase, orgId), (p) => `${p.code} ${p.vendorName} ${p.title} ${p.requisitionCode}`).filter((p) => !openOnly || isOpenPo(p.status));
        return out({
          total: rows.length,
          items: rows.slice(0, n).map((p) => ({ code: p.code, vendor: p.vendorName, for: p.title, status: PO_STATUS_LABEL[p.status], total: p.total, deliverBy: day(p.deliverBy), link: notificationHref("purchase_orders", p.id) })),
        });
      }
      if (kind === "invoices") {
        const rows = pick(await loadInvoices(supabase, orgId), (i) => `${i.code} ${i.vendorName} ${i.vendorInvoiceNo} ${i.poCode}`).filter((i) => !openOnly || (i.status !== "paid" && i.status !== "cancelled"));
        return out({
          total: rows.length,
          items: rows.slice(0, n).map((i) => ({ code: i.code, vendor: i.vendorName, theirNo: i.vendorInvoiceNo, po: i.poCode, status: INVOICE_STATUS_LABEL[i.status], total: i.total, due: Math.max(0, i.total - i.paid), dated: day(i.invoiceDate), link: notificationHref("invoices", i.id) })),
        });
      }
      if (!ON(ctx, "spares")) return notOn("Store requests (Spares & inventory)");
      const rows = pick(await loadMaterialRequests(supabase, orgId), (r) => `${r.code} ${r.purpose} ${r.departmentName} ${r.requesterName}`).filter((r) => !openOnly || isOpenMaterialRequest(r.status));
      return out({
        total: rows.length,
        items: rows.slice(0, n).map((r) => ({ code: r.code, for: r.purpose, department: r.departmentName, by: r.requesterName, status: MATERIAL_STATUS_LABEL[r.status], toGive: r.outstanding, link: notificationHref("material_requests", r.id) })),
      });
    },
  });

  const summary = betaZodTool({
    name: "summary",
    description: "Headline numbers for a period (default the last 30 days): work orders raised and completed, open and overdue now; service requests raised, resolved, active and past SLA; inspections completed and failed; assets by status.",
    inputSchema: z.object({
      from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().describe("YYYY-MM-DD"),
      to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().describe("YYYY-MM-DD"),
    }),
    eager_input_streaming: true,
    run: async ({ from, to }) => {
      const start = from ?? plusDays(today, -30);
      const end = to ?? today;
      const startTs = `${start}T00:00:00+05:30`;
      const endTs = `${plusDays(end, 1)}T00:00:00+05:30`;
      const count = async (p: PromiseLike<{ count: number | null }>) => (await p).count ?? 0;
      const wo = () => supabase.from("work_orders").select("id", { count: "exact", head: true }).eq("organization_id", orgId);
      const sr = () => supabase.from("service_requests").select("id", { count: "exact", head: true }).eq("organization_id", orgId);
      const ins = () => supabase.from("inspections").select("id", { count: "exact", head: true }).eq("organization_id", orgId);
      const ast = () => supabase.from("assets").select("id", { count: "exact", head: true }).eq("organization_id", orgId);
      const nowIso = new Date().toISOString();
      const [woRaised, woDone, woOpen, woOverdue, srRaised, srResolved, srActive, srLate, inDone, inFailed, aOk, aMaint, aStore, aRetired] = await Promise.all([
        count(wo().gte("created_at", startTs).lt("created_at", endTs)),
        count(wo().eq("status", "completed").gte("completed_at", startTs).lt("completed_at", endTs)),
        count(wo().in("status", ["scheduled", "in_progress"])),
        count(wo().in("status", ["scheduled", "in_progress"]).lt("due_on", today)),
        count(sr().gte("created_at", startTs).lt("created_at", endTs)),
        count(sr().gte("resolved_at", startTs).lt("resolved_at", endTs)),
        count(sr().in("status", ["open", "in_progress"])),
        count(sr().in("status", ["open", "in_progress"]).lt("due_at", nowIso)),
        count(ins().eq("status", "completed").gte("completed_at", startTs).lt("completed_at", endTs)),
        count(ins().eq("result", "fail").gte("completed_at", startTs).lt("completed_at", endTs)),
        count(ast().eq("status", "operational")),
        count(ast().eq("status", "under_maintenance")),
        count(ast().eq("status", "in_storage")),
        count(ast().eq("status", "retired")),
      ]);
      return out({
        period: `${formatDate(start)} to ${formatDate(end)}`,
        workOrders: { raised: woRaised, completed: woDone, openNow: woOpen, overdueNow: woOverdue },
        serviceRequests: { raised: srRaised, resolved: srResolved, activeNow: srActive, pastSlaNow: srLate },
        inspections: { completed: inDone, failed: inFailed },
        assets: { operational: aOk, underMaintenance: aMaint, inStorage: aStore, retired: aRetired },
        note: "Only records this person can see are counted.",
      });
    },
  });

  // A fixed order: the tool list is part of the cached prompt prefix.
  return [findRecords, listWorkOrders, listRequests, listInspections, assetDetails, contractsEnding, stockLevels, procurementStatus, summary];
}
