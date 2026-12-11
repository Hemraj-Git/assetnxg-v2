import "server-only";

import { ASSET_STATUS_LABEL, type AssetStatus } from "@/lib/assets";
import { PRIORITY_LABEL } from "@/lib/categories";
import { CONTRACT_STATE_LABEL, KIND_LABEL, contractState } from "@/lib/contracts";
import { dayBoundsUtc, daysBetween, todayIso } from "@/lib/dates";
import { INSPECTION_STATUS_LABEL, RESULT_LABEL } from "@/lib/inspections";
import type { ReportColumn, ReportFilters, ReportKey, ReportResult, ReportRow } from "@/lib/reports";
import { ROLE_LABELS } from "@/lib/roles";
import type { Database } from "@/lib/supabase/database.types";
import { REQUEST_KIND_LABEL, REQUEST_STATUS_LABEL } from "@/lib/service-requests";
import type { createClient } from "@/lib/supabase/server";
import { DONE_BY_LABEL, PENDING_ASSIGNMENT, WORK_STATUS_LABEL } from "@/lib/work-orders";
import { loadAssignees, type Assignee } from "../work-orders/data";
import { FORMER_MEMBER } from "@/lib/people-names";
import { CRITERIA, CRITERION_LABEL, dueText, lowCriteria, partState, vendorScore } from "@/lib/payments";
import { mapLimit } from "@/lib/map-limit";
import { SCHEDULE_CONCURRENCY, loadEvaluations, loadSchedule } from "@/lib/payments-server";
import { ITEM_TYPE_LABEL } from "@/lib/procurement";
import { byDepartment, spendByMonth } from "@/lib/procurement-analytics";
import { loadProcurementAnalytics } from "@/lib/procurement-analytics-server";

type Supabase = Awaited<ReturnType<typeof createClient>>;
type AppRole = Database["public"]["Enums"]["app_role"];

// The rows of each report, read as the signed-in Admin (RLS decides what is
// visible; modules hide the reports themselves). Values stay raw (ISO dates,
// numbers) so the CSV keeps them; the screen formats them.

const LIMIT = 20000;

type Place = { roomName: string; roomCode: string; building: string; campus: string; campusId: string; buildingId: string };

export type ReportContext = {
  supabase: Supabase;
  orgId: string;
  timeZone: string;
  filters: ReportFilters;
};

async function places(supabase: Supabase, orgId: string) {
  const [c, b, r] = await Promise.all([
    supabase.from("campuses").select("id, name").eq("organization_id", orgId),
    supabase.from("buildings").select("id, name, campus_id").eq("organization_id", orgId),
    supabase.from("rooms").select("id, code, name, building_id").eq("organization_id", orgId),
  ]);
  const failed = c.error ?? b.error ?? r.error;
  if (failed) throw new Error(`Could not load places: ${failed.message}`);
  const campus = new Map((c.data ?? []).map((x) => [x.id, x.name]));
  const building = new Map((b.data ?? []).map((x) => [x.id, x]));
  const room = new Map<string, Place>();
  for (const x of r.data ?? []) {
    const bd = building.get(x.building_id);
    room.set(x.id, {
      roomName: x.name,
      roomCode: x.code,
      building: bd?.name ?? "",
      buildingId: x.building_id,
      campus: bd ? (campus.get(bd.campus_id) ?? "") : "",
      campusId: bd?.campus_id ?? "",
    });
  }
  return { campus, building, room, rooms: r.data ?? [], buildings: b.data ?? [], campuses: c.data ?? [] };
}

/** Is a room inside the chosen campus / building / room? */
function inPlace(filter: string, roomId: string | null | undefined, room: Map<string, Place>): boolean {
  if (!filter) return true;
  if (!roomId) return false;
  const p = room.get(roomId);
  if (!p) return false;
  const [kind, id] = filter.split(":");
  return kind === "room" ? roomId === id : kind === "building" ? p.buildingId === id : p.campusId === id;
}

async function assetsOf(supabase: Supabase, orgId: string) {
  const { data, error } = await supabase
    .from("assets")
    .select("id, code, name, status, room_id, sub_category_id, manufacturer, model, serial_no, purchase_date, price, purchased_from_id, assigned_to")
    .eq("organization_id", orgId)
    .limit(LIMIT);
  if (error) throw new Error(`Could not load assets: ${error.message}`);
  return data ?? [];
}

const matches = (needle: string, ...hay: (string | null | undefined)[]) => {
  if (!needle) return true;
  const n = needle.toLocaleLowerCase("en");
  return hay.some((h) => (h ?? "").toLocaleLowerCase("en").includes(n));
};

const yesNo = (v: boolean | null) => (v === null ? null : v ? "Yes" : "No");
const pct = (part: number, whole: number) => (whole ? Math.round((part / whole) * 1000) / 10 : null);
const col = (key: string, label: string, kind: ReportColumn["kind"] = "text"): ReportColumn => ({ key, label, kind });
const roleText = (roles: readonly string[]) => roles.filter((r) => r !== "guest").map((r) => ROLE_LABELS[r as AppRole] ?? r).join(", ");

function statusCounts(statuses: AssetStatus[]) {
  const out = { operational: 0, under_maintenance: 0, retired: 0 };
  for (const s of statuses) out[s] += 1;
  return out;
}
const STATUS_COLUMNS: ReportColumn[] = [
  col("assets", "Assets", "number"),
  col("operational", ASSET_STATUS_LABEL.operational, "number"),
  col("under_maintenance", ASSET_STATUS_LABEL.under_maintenance, "number"),
  col("retired", ASSET_STATUS_LABEL.retired, "number"),
];
function sumRows(rows: ReportRow[], keys: string[], label: Record<string, string>): ReportRow {
  const out: ReportRow = { ...label };
  for (const k of keys) out[k] = rows.reduce((s, r) => s + (typeof r[k] === "number" ? (r[k] as number) : 0), 0);
  return out;
}

export async function loadReport(key: ReportKey, ctx: ReportContext): Promise<ReportResult> {
  const { supabase, orgId, timeZone, filters: f } = ctx;
  const today = todayIso(timeZone);
  const range = { from: dayBoundsUtc(f.from, timeZone).from, to: dayBoundsUtc(f.to, timeZone).to };
  const dayOf = (ts: string | null) => (ts ? todayIso(timeZone, new Date(ts)) : null);

  switch (key) {
    case "asset-master": {
      const [pl, assets, subs, cats, vendors, people] = await Promise.all([
        places(supabase, orgId),
        assetsOf(supabase, orgId),
        supabase.from("sub_categories").select("id, name, category_id").eq("organization_id", orgId),
        supabase.from("categories").select("id, name").eq("organization_id", orgId),
        supabase.from("vendors").select("id, name").eq("organization_id", orgId),
        loadAssignees(supabase, orgId),
      ]);
      const sub = new Map((subs.data ?? []).map((x) => [x.id, x]));
      const cat = new Map((cats.data ?? []).map((x) => [x.id, x.name]));
      const vendor = new Map((vendors.data ?? []).map((x) => [x.id, x.name]));
      const person = new Map(people.map((p) => [p.id, p.name]));
      const rows = assets
        .filter((a) => inPlace(f.place, a.room_id, pl.room) && matches(f.asset, a.code, a.name) && (!f.person || a.assigned_to === f.person))
        .sort((a, b) => a.code.localeCompare(b.code, "en", { numeric: true }))
        .map((a) => {
          const s = sub.get(a.sub_category_id);
          const p = pl.room.get(a.room_id);
          return {
            code: a.code,
            name: a.name,
            category: s ? (cat.get(s.category_id) ?? "") : "",
            sub_category: s?.name ?? "",
            campus: p?.campus ?? "",
            building: p?.building ?? "",
            room: p?.roomName ?? "",
            status: ASSET_STATUS_LABEL[a.status],
            manufacturer: a.manufacturer,
            model: a.model,
            serial_no: a.serial_no,
            purchase_date: a.purchase_date,
            price: a.price,
            vendor: a.purchased_from_id ? (vendor.get(a.purchased_from_id) ?? "") : null,
            assigned_to: a.assigned_to ? (person.get(a.assigned_to) ?? FORMER_MEMBER) : null,
          };
        });
      return {
        columns: [
          col("code", "Asset ID", "id"), col("name", "Name"), col("category", "Category"), col("sub_category", "Sub-category"),
          col("campus", "Campus"), col("building", "Building"), col("room", "Room"), col("status", "Status"),
          col("manufacturer", "Manufacturer"), col("model", "Model"), col("serial_no", "Serial no."), col("purchase_date", "Purchased", "date"),
          col("price", "Price", "money"), col("vendor", "Bought from"), col("assigned_to", "Assigned to"),
        ],
        rows,
        totals: rows.length ? { code: "Total", name: `${rows.length} assets`, price: rows.reduce((s, r) => s + (r.price ?? 0), 0) } : undefined,
      };
    }

    case "location-summary":
    case "room-assets": {
      const [pl, assets] = await Promise.all([places(supabase, orgId), assetsOf(supabase, orgId)]);
      const byRoom = new Map<string, AssetStatus[]>();
      for (const a of assets) byRoom.set(a.room_id, [...(byRoom.get(a.room_id) ?? []), a.status]);
      const rooms = pl.rooms.filter((r) => inPlace(f.place, r.id, pl.room));
      if (key === "room-assets") {
        const rows = rooms
          .map((r) => {
            const p = pl.room.get(r.id)!;
            const s = byRoom.get(r.id) ?? [];
            return { room_code: r.code, room: r.name, building: p.building, campus: p.campus, assets: s.length, ...statusCounts(s) };
          })
          .sort((a, b) => `${a.campus} ${a.building} ${a.room}`.localeCompare(`${b.campus} ${b.building} ${b.room}`, "en", { numeric: true }));
        return {
          columns: [col("room_code", "Room ID", "id"), col("room", "Room"), col("building", "Building"), col("campus", "Campus"), ...STATUS_COLUMNS],
          rows,
          totals: rows.length ? sumRows(rows, ["assets", "operational", "under_maintenance", "retired"], { room_code: "Total" }) : undefined,
        };
      }
      const groups = new Map<string, { campus: string; building: string; rooms: number; statuses: AssetStatus[] }>();
      for (const r of rooms) {
        const p = pl.room.get(r.id)!;
        const g = groups.get(p.buildingId) ?? { campus: p.campus, building: p.building, rooms: 0, statuses: [] };
        g.rooms += 1;
        g.statuses.push(...(byRoom.get(r.id) ?? []));
        groups.set(p.buildingId, g);
      }
      const rows = [...groups.values()]
        .map((g) => ({ campus: g.campus, building: g.building, rooms: g.rooms, assets: g.statuses.length, ...statusCounts(g.statuses) }))
        .sort((a, b) => `${a.campus} ${a.building}`.localeCompare(`${b.campus} ${b.building}`, "en", { numeric: true }));
      return {
        columns: [col("campus", "Campus"), col("building", "Building"), col("rooms", "Rooms", "number"), ...STATUS_COLUMNS],
        rows,
        totals: rows.length ? sumRows(rows, ["rooms", "assets", "operational", "under_maintenance", "retired"], { campus: "Total" }) : undefined,
      };
    }

    case "room-access": {
      const pl = await places(supabase, orgId);
      let q = supabase
        .from("room_access_logs")
        .select("code, room_id, user_id, user_name, user_role, purpose, checked_in_at, checked_out_at, forced")
        .eq("organization_id", orgId)
        .gte("checked_in_at", range.from)
        .lt("checked_in_at", range.to);
      if (f.person) q = q.eq("user_id", f.person);
      const { data, error } = await q.order("checked_in_at", { ascending: false }).limit(LIMIT);
      if (error) throw new Error(`Could not load the access log: ${error.message}`);
      const rows = (data ?? [])
        .filter((l) => inPlace(f.place, l.room_id, pl.room))
        .map((l) => {
          const p = pl.room.get(l.room_id);
          return {
            code: l.code,
            room: p?.roomName ?? "",
            building: p?.building ?? "",
            person: l.user_name,
            role: l.user_role ? ROLE_LABELS[l.user_role] : null,
            purpose: l.purpose,
            checked_in: l.checked_in_at,
            checked_out: l.checked_out_at,
            minutes: l.checked_out_at ? Math.round((Date.parse(l.checked_out_at) - Date.parse(l.checked_in_at)) / 60000) : null,
            automatic: l.checked_out_at ? yesNo(l.forced) : null,
          };
        });
      return {
        columns: [
          col("code", "Activity", "id"), col("room", "Room"), col("building", "Building"), col("person", "Person"), col("role", "Role"),
          col("purpose", "Purpose"), col("checked_in", "Checked in", "datetime"), col("checked_out", "Checked out", "datetime"),
          col("minutes", "Minutes", "number"), col("automatic", "Automatic check-out"),
        ],
        rows,
      };
    }

    case "warranty-amc": {
      const [{ data, error }, vendors] = await Promise.all([
        supabase
          .from("contracts")
          .select("id, code, kind, vendor_id, contract_no, starts_on, ends_on, not_renewing, renewed_from_id, asset_ids, cost")
          .eq("organization_id", orgId)
          .lte("starts_on", f.to)
          .gte("ends_on", f.from)
          .limit(LIMIT),
        supabase.from("vendors").select("id, name").eq("organization_id", orgId),
      ]);
      if (error) throw new Error(`Could not load contracts: ${error.message}`);
      const all = await supabase.from("contracts").select("renewed_from_id").eq("organization_id", orgId).not("renewed_from_id", "is", null);
      const renewed = new Set((all.data ?? []).map((c) => c.renewed_from_id));
      const vendor = new Map((vendors.data ?? []).map((v) => [v.id, v.name]));
      const rows = (data ?? [])
        .map((c) => {
          const st = contractState({ startsOn: c.starts_on, endsOn: c.ends_on, notRenewing: c.not_renewing, renewed: renewed.has(c.id) }, today);
          return {
            code: c.code,
            kind: KIND_LABEL[c.kind],
            vendor: c.vendor_id ? (vendor.get(c.vendor_id) ?? "") : null,
            contract_no: c.contract_no,
            starts_on: c.starts_on,
            ends_on: c.ends_on,
            state: CONTRACT_STATE_LABEL[st.state],
            days_left: daysBetween(today, c.ends_on),
            assets: c.asset_ids.length,
            cost: c.cost,
          };
        })
        .sort((a, b) => a.ends_on.localeCompare(b.ends_on));
      return {
        columns: [
          col("code", "Contract", "id"), col("kind", "Type"), col("vendor", "Vendor"), col("contract_no", "Contract no."),
          col("starts_on", "Starts", "date"), col("ends_on", "Ends", "date"), col("state", "State"), col("days_left", "Days left", "number"),
          col("assets", "Assets covered", "number"), col("cost", "Cost", "money"),
        ],
        rows,
        totals: rows.length ? sumRows(rows, ["assets", "cost"], { code: "Total" }) : undefined,
        note: "Contracts in force at any time in the dates chosen.",
      };
    }

    case "preventive":
    case "corrective": {
      const [pl, assets, people, vendors] = await Promise.all([
        places(supabase, orgId),
        assetsOf(supabase, orgId),
        loadAssignees(supabase, orgId),
        supabase.from("vendors").select("id, name").eq("organization_id", orgId),
      ]);
      let q = supabase
        .from("work_orders")
        .select("id, code, title, issue_logged, asset_id, room_id, priority, assigned_to, due_on, status, created_at, completed_at, done_by, vendor_id, vendor_cost")
        .eq("organization_id", orgId)
        .eq("kind", key);
      q = key === "preventive" ? q.gte("due_on", f.from).lte("due_on", f.to) : q.gte("created_at", range.from).lt("created_at", range.to);
      if (f.person) q = q.eq("assigned_to", f.person);
      const { data, error } = await q.order(key === "preventive" ? "due_on" : "created_at").limit(LIMIT);
      if (error) throw new Error(`Could not load jobs: ${error.message}`);
      const asset = new Map(assets.map((a) => [a.id, a]));
      const person = new Map(people.map((p) => [p.id, p.name]));
      const vendor = new Map((vendors.data ?? []).map((v) => [v.id, v.name]));
      const jobs = (data ?? []).filter((j) => {
        const a = j.asset_id ? asset.get(j.asset_id) : undefined;
        return inPlace(f.place, j.room_id ?? a?.room_id, pl.room) && (!f.asset || (a && matches(f.asset, a.code, a.name)));
      });
      const base = (j: (typeof jobs)[number]) => {
        const a = j.asset_id ? asset.get(j.asset_id) : undefined;
        const p = pl.room.get(j.room_id ?? a?.room_id ?? "");
        return {
          code: j.code ?? PENDING_ASSIGNMENT,
          asset: a ? `${a.code} ${a.name}` : null,
          room: p ? `${p.roomName} · ${p.building}` : null,
          assigned_to: j.assigned_to ? (person.get(j.assigned_to) ?? FORMER_MEMBER) : null,
          status: WORK_STATUS_LABEL[j.status],
          completed_on: dayOf(j.completed_at),
        };
      };
      if (key === "preventive") {
        const rows = jobs.map((j) => {
          const done = dayOf(j.completed_at);
          return { ...base(j), title: j.title, due_on: j.due_on, on_time: j.status === "completed" && done ? yesNo(done <= j.due_on) : null };
        });
        const completed = rows.filter((r) => r.on_time !== null);
        return {
          columns: [
            col("code", "Job", "id"), col("asset", "Asset"), col("room", "Room"), col("title", "Checklist / job"), col("assigned_to", "Assigned to"),
            col("due_on", "Due", "date"), col("status", "Status"), col("completed_on", "Completed", "date"), col("on_time", "On time"),
          ],
          rows,
          note: completed.length
            ? `Done on time: ${completed.filter((r) => r.on_time === "Yes").length} of ${completed.length} completed (${pct(completed.filter((r) => r.on_time === "Yes").length, completed.length)}%).`
            : "No preventive jobs completed in these dates.",
        };
      }
      const rows = jobs.map((j) => {
        const raised = dayOf(j.created_at)!;
        const done = dayOf(j.completed_at);
        return {
          ...base(j),
          issue: j.issue_logged ?? j.title,
          priority: PRIORITY_LABEL[j.priority],
          raised_on: raised,
          days_to_fix: j.status === "completed" && done ? daysBetween(raised, done) : null,
          done_by: j.done_by ? DONE_BY_LABEL[j.done_by] : null,
          vendor: j.vendor_id ? (vendor.get(j.vendor_id) ?? "") : null,
          vendor_cost: j.vendor_cost,
        };
      });
      return {
        columns: [
          col("code", "Job", "id"), col("asset", "Asset"), col("room", "Room"), col("issue", "Issue"), col("priority", "Priority"),
          col("assigned_to", "Assigned to"), col("raised_on", "Raised", "date"), col("completed_on", "Completed", "date"),
          col("days_to_fix", "Days to fix", "number"), col("done_by", "Done by"), col("vendor", "Vendor"), col("vendor_cost", "Vendor cost", "money"),
          col("status", "Status"),
        ],
        rows,
        totals: rows.length ? sumRows(rows, ["vendor_cost"], { code: "Total" }) : undefined,
      };
    }

    case "inspections": {
      const [pl, assets, people] = await Promise.all([places(supabase, orgId), assetsOf(supabase, orgId), loadAssignees(supabase, orgId)]);
      let q = supabase
        .from("inspections")
        .select("code, title, asset_id, room_id, assigned_to, due_on, status, result, completed_at")
        .eq("organization_id", orgId)
        .gte("due_on", f.from)
        .lte("due_on", f.to);
      if (f.person) q = q.eq("assigned_to", f.person);
      const { data, error } = await q.order("due_on").limit(LIMIT);
      if (error) throw new Error(`Could not load inspections: ${error.message}`);
      const asset = new Map(assets.map((a) => [a.id, a]));
      const person = new Map(people.map((p) => [p.id, p.name]));
      const rows = (data ?? [])
        .filter((i) => {
          const a = i.asset_id ? asset.get(i.asset_id) : undefined;
          return inPlace(f.place, i.room_id ?? a?.room_id, pl.room) && (!f.asset || (a && matches(f.asset, a.code, a.name)));
        })
        .map((i) => {
          const a = i.asset_id ? asset.get(i.asset_id) : undefined;
          const p = pl.room.get(i.room_id ?? a?.room_id ?? "");
          return {
            code: i.code,
            title: i.title,
            asset: a ? `${a.code} ${a.name}` : null,
            room: p ? `${p.roomName} · ${p.building}` : null,
            inspector: i.assigned_to ? (person.get(i.assigned_to) ?? FORMER_MEMBER) : null,
            due_on: i.due_on,
            status: INSPECTION_STATUS_LABEL[i.status],
            result: i.result ? RESULT_LABEL[i.result] : null,
            completed_on: dayOf(i.completed_at),
          };
        });
      const done = rows.filter((r) => r.result !== null);
      return {
        columns: [
          col("code", "Inspection", "id"), col("title", "Inspection"), col("asset", "Asset"), col("room", "Room"), col("inspector", "Inspector"),
          col("due_on", "Due", "date"), col("status", "Status"), col("result", "Result"), col("completed_on", "Completed", "date"),
        ],
        rows,
        note: done.length
          ? `Compliance: ${done.filter((r) => r.result === "Pass").length} passed of ${done.length} completed (${pct(done.filter((r) => r.result === "Pass").length, done.length)}%).`
          : "No inspections completed in these dates.",
      };
    }

    case "service-requests": {
      const [pl, assets] = await Promise.all([places(supabase, orgId), assetsOf(supabase, orgId)]);
      const { data, error } = await supabase
        .from("service_requests")
        .select("code, title, kind, priority, requester_name, room_id, asset_id, created_at, due_at, status, resolved_at, closed_at, work_order_id")
        .eq("organization_id", orgId)
        .gte("created_at", range.from)
        .lt("created_at", range.to)
        .order("created_at", { ascending: false })
        .limit(LIMIT);
      if (error) throw new Error(`Could not load requests: ${error.message}`);
      const jobIds = [...new Set((data ?? []).map((r) => r.work_order_id).filter((x): x is string => Boolean(x)))];
      const jobs = jobIds.length ? await supabase.from("work_orders").select("id, code").in("id", jobIds) : { data: [] };
      const jobCode = new Map((jobs.data ?? []).map((j) => [j.id, j.code]));
      const asset = new Map(assets.map((a) => [a.id, a]));
      const now = Date.now();
      const rows = (data ?? [])
        .filter((r) => {
          const a = r.asset_id ? asset.get(r.asset_id) : undefined;
          return inPlace(f.place, r.room_id, pl.room) && (!f.asset || (a && matches(f.asset, a.code, a.name)));
        })
        .map((r) => {
          const a = r.asset_id ? asset.get(r.asset_id) : undefined;
          const p = pl.room.get(r.room_id);
          const finished = r.resolved_at ?? r.closed_at;
          const met = finished ? Date.parse(finished) <= Date.parse(r.due_at) : now > Date.parse(r.due_at) ? false : null;
          return {
            code: r.code,
            title: r.title,
            kind: REQUEST_KIND_LABEL[r.kind],
            priority: PRIORITY_LABEL[r.priority],
            requester: r.requester_name,
            room: p ? `${p.roomName} · ${p.building}` : null,
            asset: a ? `${a.code} ${a.name}` : null,
            raised: r.created_at,
            deadline: r.due_at,
            status: REQUEST_STATUS_LABEL[r.status],
            resolved: finished,
            deadline_met: yesNo(met),
            job: r.work_order_id ? (jobCode.get(r.work_order_id) ?? PENDING_ASSIGNMENT) : null,
          };
        });
      const judged = rows.filter((r) => r.deadline_met !== null);
      return {
        columns: [
          col("code", "Request", "id"), col("title", "Title"), col("kind", "Type"), col("priority", "Priority"), col("requester", "Raised by"),
          col("room", "Room"), col("asset", "Asset"), col("raised", "Raised", "datetime"), col("deadline", "Deadline", "datetime"),
          col("status", "Status"), col("resolved", "Resolved / closed", "datetime"), col("deadline_met", "Deadline met"), col("job", "Job", "id"),
        ],
        rows,
        note: judged.length
          ? `Deadline met: ${judged.filter((r) => r.deadline_met === "Yes").length} of ${judged.length} (${pct(judged.filter((r) => r.deadline_met === "Yes").length, judged.length)}%).`
          : undefined,
      };
    }

    case "technician-workload": {
      const people: Assignee[] = (await loadAssignees(supabase, orgId)).filter((p) => !f.person || p.id === f.person);
      const [jobs, insp] = await Promise.all([
        supabase
          .from("work_orders")
          .select("assigned_to, status, due_on, completed_at")
          .eq("organization_id", orgId)
          .not("assigned_to", "is", null)
          .or(`status.in.(scheduled,in_progress),completed_at.gte.${range.from}`)
          .limit(LIMIT * 2),
        supabase
          .from("inspections")
          .select("assigned_to, status, due_on, completed_at")
          .eq("organization_id", orgId)
          .not("assigned_to", "is", null)
          .or(`status.in.(scheduled,in_progress),completed_at.gte.${range.from}`)
          .limit(LIMIT * 2),
      ]);
      const inRange = (ts: string | null) => Boolean(ts && ts >= range.from && ts < range.to);
      const open = (s: string) => s === "scheduled" || s === "in_progress";
      const rows = people
        .map((p) => {
          const mine = (jobs.data ?? []).filter((j) => j.assigned_to === p.id);
          const mineI = (insp.data ?? []).filter((i) => i.assigned_to === p.id);
          const doneJobs = mine.filter((j) => j.status === "completed" && inRange(j.completed_at));
          const onTime = doneJobs.filter((j) => dayOf(j.completed_at)! <= j.due_on).length;
          return {
            person: p.name,
            role: roleText(p.roles),
            open_jobs: mine.filter((j) => open(j.status)).length,
            overdue_jobs: mine.filter((j) => open(j.status) && daysBetween(today, j.due_on) < 0).length,
            jobs_completed: doneJobs.length,
            on_time: pct(onTime, doneJobs.length),
            open_inspections: mineI.filter((i) => open(i.status)).length,
            inspections_completed: mineI.filter((i) => i.status === "completed" && inRange(i.completed_at)).length,
          };
        })
        .filter((r) => r.open_jobs + r.jobs_completed + r.open_inspections + r.inspections_completed > 0 || f.person)
        .sort((a, b) => b.open_jobs + b.open_inspections - (a.open_jobs + a.open_inspections) || a.person.localeCompare(b.person));
      return {
        columns: [
          col("person", "Person"), col("role", "Role"), col("open_jobs", "Open jobs", "number"), col("overdue_jobs", "Overdue jobs", "number"),
          col("jobs_completed", "Jobs completed", "number"), col("on_time", "Done on time", "percent"),
          col("open_inspections", "Open inspections", "number"), col("inspections_completed", "Inspections completed", "number"),
        ],
        rows,
        totals: rows.length
          ? sumRows(rows, ["open_jobs", "overdue_jobs", "jobs_completed", "open_inspections", "inspections_completed"], { person: "Total" })
          : undefined,
        note: "Completed counts are for the dates chosen; open work is counted whatever its date.",
      };
    }

    case "payments": {
      const bounds = { from: dayBoundsUtc(f.from, timeZone).from, to: dayBoundsUtc(f.to, timeZone).to };
      const pos = await supabase
        .from("purchase_orders")
        .select("id, code, vendor_id, requisition_id, issued_at")
        .eq("organization_id", orgId)
        .neq("status", "cancelled")
        .gte("issued_at", bounds.from)
        .lte("issued_at", bounds.to)
        .order("issued_at")
        .limit(2000);
      if (pos.error) throw new Error(`Could not load the report: ${pos.error.message}`);
      const list = pos.data ?? [];
      const ids = list.map((p) => p.id);
      const [vendors, reqs, depts, requests, schedules] = await Promise.all([
        ids.length ? supabase.from("vendors").select("id, name").in("id", [...new Set(list.map((p) => p.vendor_id))]) : Promise.resolve({ data: [] }),
        ids.length ? supabase.from("requisitions").select("id, department_id, kind").in("id", [...new Set(list.map((p) => p.requisition_id))]) : Promise.resolve({ data: [] }),
        supabase.from("departments").select("id, name").eq("organization_id", orgId),
        ids.length ? supabase.from("payment_requests").select("id, part_id").in("po_id", ids) : Promise.resolve({ data: [] }),
        // One schedule per order: a few at a time, not all together.
        mapLimit(list, SCHEDULE_CONCURRENCY, (p) => loadSchedule(supabase, orgId, p.id)),
      ]);
      const reqIds = (requests.data ?? []).map((r) => r.id);
      const made = reqIds.length ? ((await supabase.from("po_payments").select("payment_request_id, kind, tds").in("payment_request_id", reqIds)).data ?? []) : [];
      const partOf = new Map((requests.data ?? []).map((r) => [r.id, r.part_id]));
      const tds = new Map<string, number>();
      for (const m of made) {
        const part = partOf.get(m.payment_request_id);
        if (part) tds.set(part, (tds.get(part) ?? 0) + (m.kind === "payment" ? 1 : -1) * Math.round(Number(m.tds) * 100));
      }
      const vendor = new Map((vendors.data ?? []).map((v) => [v.id, v.name]));
      const req = new Map((reqs.data ?? []).map((r) => [r.id, r]));
      const dept = new Map((depts.data ?? []).map((d) => [d.id, d.name]));
      const today = todayIso(timeZone);
      const rows = list.flatMap((p, i) => {
        const r = req.get(p.requisition_id);
        if (f.department && r?.department_id !== f.department) return [];
        return schedules[i].map((s) => ({
          sent_on: todayIso(timeZone, new Date(p.issued_at!)),
          po: p.code,
          vendor: vendor.get(p.vendor_id) ?? "—",
          department: r ? (dept.get(r.department_id) ?? "—") : "—",
          part: s.label,
          due: dueText(s, r?.kind === "service"),
          pay_by: s.payBy,
          state: partState(s, today).text,
          amount: s.amount,
          requested: s.requested,
          paid: s.paid,
          tds: (tds.get(s.id) ?? 0) / 100,
          outstanding: Math.round(s.amount * 100 - s.paid * 100) / 100,
        }));
      });
      const sum = (k: "amount" | "requested" | "paid" | "tds" | "outstanding") => rows.reduce((n, r) => n + Math.round(r[k] * 100), 0) / 100;
      return {
        columns: [
          { key: "sent_on", label: "Sent", kind: "date" },
          { key: "po", label: "PO", kind: "id" },
          { key: "vendor", label: "Vendor", kind: "text" },
          { key: "department", label: "Department", kind: "text" },
          { key: "part", label: "Part", kind: "text" },
          { key: "due", label: "Due", kind: "text" },
          { key: "pay_by", label: "Pay by", kind: "date" },
          { key: "state", label: "State", kind: "text" },
          { key: "amount", label: "Amount", kind: "money" },
          { key: "requested", label: "Asked for", kind: "money" },
          { key: "paid", label: "Paid", kind: "money" },
          { key: "tds", label: "of it TDS", kind: "money" },
          { key: "outstanding", label: "Outstanding", kind: "money" },
        ],
        rows,
        totals: { po: "Total", amount: sum("amount"), requested: sum("requested"), paid: sum("paid"), tds: sum("tds"), outstanding: sum("outstanding") },
        note: "Paid is before TDS is taken off. Orders made before payment schedules have no parts and are left out.",
      };
    }

    case "vendor-performance": {
      const list = (await loadEvaluations(supabase, orgId)).filter((e) => {
        const on = todayIso(timeZone, new Date(e.evaluatedAt));
        return on >= f.from && on <= f.to;
      });
      const ids = [...new Set(list.map((e) => e.vendorId))];
      const vendors = ids.length ? ((await supabase.from("vendors").select("id, code, name").in("id", ids)).data ?? []) : [];
      const rows = vendors
        .map((v) => {
          const mine = list.filter((e) => e.vendorId === v.id);
          const score = vendorScore(mine.map((e) => e.ratings))!;
          return { code: v.code, vendor: v.name, orders: score.count, average: score.average, ...score.by, ones: mine.reduce((n, e) => n + lowCriteria(e.ratings).length, 0) };
        })
        .sort((a, b) => b.average - a.average || a.vendor.localeCompare(b.vendor));
      return {
        columns: [
          { key: "code", label: "Number", kind: "id" },
          { key: "vendor", label: "Vendor", kind: "text" },
          { key: "orders", label: "Orders evaluated", kind: "number" },
          { key: "average", label: "Average (of 5)", kind: "number" },
          ...CRITERIA.map((c): ReportColumn => ({ key: c, label: CRITERION_LABEL[c], kind: "number" })),
          { key: "ones", label: "Ratings of 1", kind: "number" },
        ],
        rows,
        note: "Rated 1 to 5 by the Procurement Executive or Manager once the requisition is completed.",
      };
    }

    case "procurement-departments": {
      const { requisitions, lines } = await loadProcurementAnalytics(supabase, orgId, timeZone, f.from, f.to, { department: f.department, type: f.type });
      const rows = byDepartment(requisitions, lines);
      const sum = (k: "raised" | "completed" | "rejected" | "open" | "urgent" | "asset" | "consumable" | "service" | "total") =>
        Math.round(rows.reduce((n, r) => n + r[k], 0) * 100) / 100;
      return {
        columns: [
          { key: "department", label: "Department", kind: "text" },
          { key: "raised", label: "Raised", kind: "number" },
          { key: "completed", label: "Completed", kind: "number" },
          { key: "rejected", label: "Rejected", kind: "number" },
          { key: "open", label: "In progress", kind: "number" },
          { key: "urgent", label: "Urgent", kind: "number" },
          { key: "asset", label: "Assets", kind: "money" },
          { key: "consumable", label: "Consumables", kind: "money" },
          { key: "service", label: "Services", kind: "money" },
          { key: "total", label: "Total ordered", kind: "money" },
          { key: "avgDays", label: "Avg days to complete", kind: "number" },
        ],
        rows: rows.map((r) => ({ ...r })),
        totals: {
          department: "All departments",
          raised: sum("raised"),
          completed: sum("completed"),
          rejected: sum("rejected"),
          open: sum("open"),
          urgent: sum("urgent"),
          asset: sum("asset"),
          consumable: sum("consumable"),
          service: sum("service"),
          total: sum("total"),
          avgDays: null,
        },
        note: "Requests count by the day they were raised; money by the day the purchase order went to the vendor, with GST.",
      };
    }

    case "purchase-register": {
      const { lines } = await loadProcurementAnalytics(supabase, orgId, timeZone, f.from, f.to, { department: f.department, type: f.type });
      const rows = [...lines]
        .sort((a, b) => a.sentOn.localeCompare(b.sentOn) || a.poCode.localeCompare(b.poCode, "en", { numeric: true }))
        .map((l) => ({
          sent_on: l.sentOn,
          po: l.poCode,
          requisition: l.requisitionCode,
          department: l.department,
          requester: l.requester,
          type: ITEM_TYPE_LABEL[l.itemType],
          category: l.category,
          description: l.description,
          vendor: l.vendor,
          quantity: l.quantity,
          unit: l.unit,
          unit_price: l.unitPrice,
          gst: l.taxPercent,
          value: l.value,
        }));
      return {
        columns: [
          { key: "sent_on", label: "Sent", kind: "date" },
          { key: "po", label: "PO", kind: "id" },
          { key: "requisition", label: "Requisition", kind: "id" },
          { key: "department", label: "Department", kind: "text" },
          { key: "requester", label: "Requester", kind: "text" },
          { key: "type", label: "Type", kind: "text" },
          { key: "category", label: "Category", kind: "text" },
          { key: "description", label: "Item", kind: "text" },
          { key: "vendor", label: "Vendor", kind: "text" },
          { key: "quantity", label: "Qty", kind: "number" },
          { key: "unit", label: "Unit", kind: "text" },
          { key: "unit_price", label: "Unit price", kind: "money" },
          { key: "gst", label: "GST %", kind: "number" },
          { key: "value", label: "Value with GST", kind: "money" },
        ],
        rows,
        totals: { sent_on: null, description: "Total", value: Math.round(rows.reduce((n, r) => n + r.value, 0) * 100) / 100 },
      };
    }

    case "department-spend": {
      const { lines } = await loadProcurementAnalytics(supabase, orgId, timeZone, f.from, f.to, { department: f.department, type: f.type });
      const rows = spendByMonth(lines);
      return {
        columns: [
          { key: "month", label: "Month", kind: "text" },
          { key: "department", label: "Department", kind: "text" },
          { key: "asset", label: "Assets", kind: "money" },
          { key: "consumable", label: "Consumables", kind: "money" },
          { key: "service", label: "Services", kind: "money" },
          { key: "total", label: "Total", kind: "money" },
        ],
        rows: rows.map((r) => ({ ...r })),
        totals: { month: "Total", total: Math.round(rows.reduce((n, r) => n + r.total, 0) * 100) / 100 },
      };
    }

    case "spares": {
      const [pl, { data, error }, subs] = await Promise.all([
        places(supabase, orgId),
        supabase.from("spares").select("code, name, part_no, quantity, min_stock, unit_cost, room_id, sub_category_id").eq("organization_id", orgId).limit(LIMIT),
        supabase.from("sub_categories").select("id, name").eq("organization_id", orgId),
      ]);
      if (error) throw new Error(`Could not load spares: ${error.message}`);
      const sub = new Map((subs.data ?? []).map((x) => [x.id, x.name]));
      const rows = (data ?? [])
        .filter((s) => inPlace(f.place, s.room_id, pl.room))
        .sort((a, b) => a.code.localeCompare(b.code, "en", { numeric: true }))
        .map((s) => {
          const p = s.room_id ? pl.room.get(s.room_id) : undefined;
          return {
            code: s.code,
            name: s.name,
            sub_category: s.sub_category_id ? (sub.get(s.sub_category_id) ?? "") : null,
            part_no: s.part_no,
            quantity: s.quantity,
            min_stock: s.min_stock,
            below_min: s.min_stock !== null ? yesNo(s.quantity < s.min_stock) : null,
            store: p ? `${p.roomName} · ${p.building}` : null,
            unit_cost: s.unit_cost,
            value: s.unit_cost !== null ? Math.round(s.quantity * s.unit_cost * 100) / 100 : null,
          };
        });
      return {
        columns: [
          col("code", "Spare ID", "id"), col("name", "Name"), col("sub_category", "Sub-category"), col("part_no", "Part no."),
          col("quantity", "In stock", "number"), col("min_stock", "Minimum", "number"), col("below_min", "Below minimum"), col("store", "Kept in"),
          col("unit_cost", "Unit cost", "money"), col("value", "Value", "money"),
        ],
        rows,
        totals: rows.length ? sumRows(rows, ["quantity", "value"], { code: "Total" }) : undefined,
      };
    }
  }
}
