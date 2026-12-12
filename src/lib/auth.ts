import "server-only";

import { cacheLife, cacheTag } from "next/cache";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import type { Database } from "@/lib/supabase/database.types";
import { createAnonClient } from "@/lib/supabase/anon";
import { createClient } from "@/lib/supabase/server";
import { moduleEnabled, type AppModule, type ModuleRequirement } from "@/lib/modules";
import { DEFAULT_CURRENCY, DEFAULT_LOCALE, moneyFormatter, type MoneyFormatter } from "@/lib/money";
import { isConsoleHost, isValidOrgSlug, orgSlugFromHost } from "@/lib/org-slug";
import { deskAccess } from "@/lib/procurement";
import { requestHost } from "@/lib/request-host";

// Data access layer for "who is this, which client is this for, and what may
// they use". Every page and Server Action asks here; the proxy's redirect is
// only a hint, and RLS checks every row regardless. React cache() dedupes the
// lookups within one request.

export type AppRole = Database["public"]["Enums"]["app_role"];

export type Brand = {
  id: string;
  name: string;
  shortName: string;
  slug: string;
  logoUrl: string | null;
  logoMarkUrl: string | null;
  status: "active" | "suspended";
};

export type OrgContext =
  | { status: "no-organisation" }
  | { status: "unknown-organisation"; slug: string }
  | { status: "suspended"; brand: Brand }
  | { status: "signed-out"; brand: Brand }
  | { status: "not-a-member"; brand: Brand; userId: string }
  | {
      status: "ok";
      brand: Brand;
      user: { id: string; email: string | null; fullName: string | null };
      roles: AppRole[];
      modules: AppModule[];
      timeZone: string;
      /** ISO 4217 code: INR, NGN… (console setting). */
      currency: string;
      /** Number format: en-IN, en-GB… (console setting). */
      locale: string;
    };

/** True when this request is for the super-admin console's address. */
export const isConsoleRequest = cache(async (): Promise<boolean> => {
  return isConsoleHost(requestHost(await headers()));
});

/** The client (organisation) slug for this request: subdomain first, else
 *  DEV_ORG_SLUG. Never a client on the console's address. */
export const getOrgSlug = cache(async (): Promise<string | null> => {
  const host = requestHost(await headers());
  if (isConsoleHost(host)) return null;

  const fromHost = orgSlugFromHost(host);
  if (fromHost) return fromHost;

  // Local dev on plain localhost, or a preview URL: a server-only setting.
  const fallback = process.env.DEV_ORG_SLUG;
  return isValidOrgSlug(fallback) ? fallback : null;
});

/** Public brand and status for this request's client (sign-in page, shell). */
export const getBrand = cache(async (): Promise<Brand | null> => {
  const slug = await getOrgSlug();
  if (!slug) return null;
  return lookupBrand(slug);
});

/** Tag on every cached brand: the console clears it when it changes a
 *  client's name, logo or status (updateTag). */
export const BRAND_TAG = "org-brand";

/**
 * The brand is public (org_lookup is granted to anon) and changes rarely, so
 * it is kept for a minute instead of being asked on every request. Each
 * server keeps its own copy, so a change made in the console reaches every
 * page within about a minute at most. Pausing a client takes effect at once
 * regardless: the database checks the client's status on every row.
 */
async function lookupBrand(slug: string): Promise<Brand | null> {
  "use cache";
  cacheTag(BRAND_TAG);
  cacheLife({ stale: 60, revalidate: 60, expire: 300 });

  const { data, error } = await createAnonClient().rpc("org_lookup", { org_slug: slug });
  if (error) throw new Error(`Could not load the organisation: ${error.message}`);

  const row = data?.[0];
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    shortName: row.short_name,
    slug: row.slug,
    logoUrl: row.logo_url ?? null,
    logoMarkUrl: row.logo_mark_url ?? null,
    status: row.status === "suspended" ? "suspended" : "active",
  };
}

/** The signed-in user's id from a verified JWT, or null. */
export const getUserId = cache(async (): Promise<string | null> => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  return data?.claims?.sub ?? null;
});

/** Everything a page needs to decide what to show. */
export const getOrgContext = cache(async (): Promise<OrgContext> => {
  const slug = await getOrgSlug();
  if (!slug) return { status: "no-organisation" };

  // Both at once: neither needs the other.
  const [brand, userId] = await Promise.all([getBrand(), getUserId()]);
  if (!brand) return { status: "unknown-organisation", slug };
  if (brand.status === "suspended") return { status: "suspended", brand };
  if (!userId) return { status: "signed-out", brand };

  // Scoped to this client: the database shows nothing from any other.
  const supabase = await createClient({ orgId: brand.id });
  const account = await loadAccount(supabase, brand.id, userId);
  if (!account) return { status: "not-a-member", brand, userId };
  // Signed in with a temporary password: choose your own first (owner, 22-11-2026).
  if (account.mustSetPassword) redirect("/set-password");

  return {
    status: "ok",
    brand,
    user: { id: userId, email: account.email, fullName: account.fullName },
    roles: account.roles,
    modules: account.modules,
    timeZone: account.timeZone,
    currency: account.currency,
    locale: account.locale,
  };
});

type Account = {
  roles: AppRole[];
  email: string | null;
  fullName: string | null;
  mustSetPassword: boolean;
  modules: AppModule[];
  timeZone: string;
  currency: string;
  locale: string;
};

/**
 * This person in this client: membership, profile, time zone and modules,
 * in one call (my_org_context). Null when they aren't a member or the client
 * isn't active. Until that function is in the database (a deploy that comes
 * before its migration), the four separate reads it replaced.
 */
async function loadAccount(supabase: Awaited<ReturnType<typeof createClient>>, orgId: string, userId: string): Promise<Account | null> {
  const one = await supabase.rpc("my_org_context", { p_org: orgId });
  if (!one.error) {
    const row = one.data?.[0];
    return row
      ? {
          roles: row.roles,
          email: row.email,
          fullName: row.full_name,
          mustSetPassword: row.must_set_password,
          modules: row.modules,
          timeZone: row.time_zone,
          // Until 20261212130000 is in the database the function has no currency or locale.
          currency: (row as { currency?: string | null }).currency?.trim() || DEFAULT_CURRENCY,
          locale: (row as { locale?: string | null }).locale || DEFAULT_LOCALE,
        }
      : null;
  }
  if (one.error.code !== "PGRST202") throw new Error(`Could not load your account: ${one.error.message}`);

  const [membership, profile, org, modules] = await Promise.all([
    supabase.from("memberships").select("roles").eq("organization_id", orgId).eq("user_id", userId).maybeSingle(),
    supabase.from("profiles").select("email, full_name, must_set_password").eq("id", userId).maybeSingle(),
    supabase.from("organizations").select("time_zone, currency, locale").eq("id", orgId).maybeSingle(),
    supabase.from("organization_modules").select("module").eq("organization_id", orgId).eq("enabled", true),
  ]);
  const failed = membership.error ?? profile.error ?? org.error ?? modules.error;
  if (failed) throw new Error(`Could not load your account: ${failed.message}`);
  if (!membership.data || !org.data) return null;
  return {
    roles: membership.data.roles,
    email: profile.data?.email ?? null,
    fullName: profile.data?.full_name ?? null,
    mustSetPassword: Boolean(profile.data?.must_set_password),
    modules: (modules.data ?? []).map((m) => m.module),
    timeZone: org.data.time_zone,
    currency: org.data.currency?.trim() || DEFAULT_CURRENCY,
    locale: org.data.locale || DEFAULT_LOCALE,
  };
}

/** This client's amounts for server code: symbol, amount(n), money(n). */
export function orgMoney(ctx: { currency: string; locale: string }): MoneyFormatter {
  return moneyFormatter({ currency: ctx.currency, locale: ctx.locale });
}

/** Desktop pages are for Admins only (docs/context/01-product.md). */
export function isAdmin(roles: readonly AppRole[]): boolean {
  return roles.includes("admin");
}

/**
 * For pages and Server Actions that read or change client data: the signed-in
 * member's context and a Supabase client scoped to this client. Anything else
 * (signed out, wrong client, paused) stops here.
 */
export async function requireMember() {
  const ctx = await getOrgContext();
  if (ctx.status === "signed-out") redirect("/sign-in");
  if (ctx.status !== "ok") notFound();
  const supabase = await createClient({ orgId: ctx.brand.id });
  return { ctx, supabase };
}

/** As requireMember, for desk pages and actions that only Admins use. The
 *  database checks the Admin role again on every row. */
export async function requireAdmin() {
  const member = await requireMember();
  if (!isAdmin(member.ctx.roles)) notFound();
  return member;
}

/** As requireAdmin, and the client must have the module switched on (the
 *  database's policies check the module again). */
export async function requireAdminModule(required: ModuleRequirement) {
  const admin = await requireAdmin();
  if (!moduleEnabled(required, admin.ctx.modules)) notFound();
  return admin;
}

/** As requireMember, and the client must have the module switched on. */
export async function requireModule(required: ModuleRequirement) {
  const member = await requireMember();
  if (!moduleEnabled(required, member.ctx.modules)) notFound();
  return member;
}

/** The desk's procurement pages: the procurement roles that use the desk
 *  (owner, 19-11-2026), with the module on. RLS decides which records. */
export async function requireProcurementDesk() {
  const member = await requireModule("procurement");
  if (!deskAccess(member.ctx.roles, member.ctx.modules).procurement) notFound();
  return member;
}

/** Requisitions on the desk: the procurement roles, and Admins, who see
 *  them too (owner, 21-11-2026). RLS decides which rows. */
export async function requireRequisitionsDesk() {
  const member = await requireModule("procurement");
  const access = deskAccess(member.ctx.roles, member.ctx.modules);
  if (!access.procurement && !access.admin) notFound();
  return { ...member, access };
}

/** The desk pages every staff member has (owner, 02-12-2026): overview,
 *  requisitions, waiting for me, assets to register. RLS decides which rows.
 *  Payments, purchase orders and PO terms keep their own, narrower checks. */
export async function requireProcurementStaff() {
  const member = await requireModule("procurement");
  const access = deskAccess(member.ctx.roles, member.ctx.modules);
  if (!access.staff && !access.procurement && !access.admin) notFound();
  return { ...member, access };
}

/** Reports: Admins see them all; the Procurement Manager, Accounts, Dean and
 *  Director see the procurement ones (owner, 01-12-2026); the inventory
 *  keepers the asset and stock ones (10-12-2026). */
export async function requireReports() {
  const member = await requireMember();
  const base = deskAccess(member.ctx.roles, member.ctx.modules);
  const access = { ...base, inventory: await keepsInventory(member) };
  if (!access.reports && !access.inventory) notFound();
  return { ...member, access };
}

/** In the procurement flow, so sees the assets and keeps the inventory
 *  (owner, 10-12-2026): Admins, INVENTORY_ROLES, or whoever heads a
 *  department. The database checks the same (private.my_inventory_org_ids). */
export async function keepsInventory(member: { ctx: Extract<OrgContext, { status: "ok" }>; supabase: Awaited<ReturnType<typeof createClient>> }): Promise<boolean> {
  if (deskAccess(member.ctx.roles, member.ctx.modules).inventory) return true;
  if (member.ctx.roles.every((r) => r === "guest")) return false;
  const { data } = await member.supabase
    .from("departments")
    .select("id")
    .eq("organization_id", member.ctx.brand.id)
    .eq("head_user_id", member.ctx.user.id)
    .limit(1);
  return (data ?? []).length > 0;
}

/** The asset pages, read only for the inventory keepers; `canEdit` is the
 *  Admin's (adding, changing, deleting, QR labels, documents). */
export async function requireAssetsView() {
  const member = await requireMember();
  if (!(await keepsInventory(member))) notFound();
  return { ...member, canEdit: isAdmin(member.ctx.roles) };
}

/** Spares & inventory: Admins and the inventory keepers, with the module on.
 *  Deploying a spare as an asset stays with Admins (`canDeploy`). */
export async function requireInventory() {
  const member = await requireModule("spares");
  if (!(await keepsInventory(member))) notFound();
  return { ...member, canDeploy: isAdmin(member.ctx.roles) };
}

// ───────────── Super-admin console ─────────────

export type PlatformAdmin = { id: string; email: string | null; fullName: string | null };

/** The signed-in platform admin on the console's address, or null. */
export const getPlatformAdmin = cache(async (): Promise<PlatformAdmin | null> => {
  if (!(await isConsoleRequest())) return null;
  const userId = await getUserId();
  if (!userId) return null;

  const supabase = await createClient();
  const [admin, profile] = await Promise.all([
    supabase.from("platform_admins").select("user_id").eq("user_id", userId).maybeSingle(),
    supabase.from("profiles").select("email, full_name, must_set_password").eq("id", userId).maybeSingle(),
  ]);
  if (admin.error) throw new Error(`Could not check console access: ${admin.error.message}`);
  if (!admin.data) return null;
  if (profile.data?.must_set_password) redirect("/set-password");

  return { id: userId, email: profile.data?.email ?? null, fullName: profile.data?.full_name ?? null };
});

/**
 * For console pages and Server Actions. Only on the console's address and
 * only for platform admins; the database checks again in every platform_*
 * function.
 */
export async function requirePlatformAdmin() {
  if (!(await isConsoleRequest())) notFound();
  if (!(await getUserId())) redirect("/sign-in?next=/console");
  const admin = await getPlatformAdmin();
  if (!admin) notFound();
  const supabase = await createClient();
  return { admin, supabase };
}
