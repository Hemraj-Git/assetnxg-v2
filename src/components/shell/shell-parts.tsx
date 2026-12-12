import Link from "next/link";
import { redirect } from "next/navigation";
import { cache, type ReactNode } from "react";
import { dehydrate, HydrationBoundary } from "@tanstack/react-query";
import { getBrand, getOrgContext, isConsoleRequest, type Brand } from "@/lib/auth";
import { initials } from "@/lib/initials";
import { loadBell } from "@/lib/notifications-server";
import { canUseAssistant, canUseDesk, deskAccess } from "@/lib/procurement";
import { makeQueryClient } from "@/lib/query/client";
import { qk } from "@/lib/query/keys";
import { roleSummary } from "@/lib/roles";
import { loadNavBadges } from "@/lib/shell-server";
import { createClient } from "@/lib/supabase/server";
import { getDevice, hasBothWorkspaces } from "@/lib/workspace-server";
import { formatDate, formatTime } from "@/lib/dates";
import { requestOrigin } from "@/lib/request-origin";
import { OrgFormatProvider } from "@/components/org-format";
import { AboutButton, type AboutInfo } from "./about-dialog";
import { AccountMenu } from "./account-menu";
import { CheckedInBar } from "./checked-in-bar";
import { CommandPalette } from "./command-palette";
import { CreateMenu } from "./create-menu";
import { ADMIN_HOME } from "./nav-config";
import { AssistantLauncher } from "./assistant-launcher";
import { NotificationBell } from "./notification-bell";
import { SideNav } from "./side-nav";

// Server parts of the shell. Each reads request data (host, session), so the
// layout renders each one inside its own <Suspense> (Cache Components).

// ───────────── Client logo slot (canvas · Client logo slot) ─────────────

function InitialsTile({ brand }: { brand: Brand }) {
  return (
    <span
      aria-hidden
      className="inline-flex size-8 flex-none items-center justify-center rounded-sm bg-text text-[12.5px] font-semibold tracking-[.02em] text-surface"
    >
      {initials(brand.name)}
    </span>
  );
}

/** Wide logo; without one, an initials tile and the name. */
export async function BrandWide() {
  const brand = await getBrand();
  if (!brand) return <span className="text-sm font-semibold">AssetNXG</span>;

  return (
    <Link
      href={ADMIN_HOME}
      aria-label={`${brand.name}, home`}
      className="flex h-12 w-[200px] min-w-0 items-center gap-2.5 text-text no-underline"
    >
      {brand.logoUrl ? (
        // White plate in dark theme: client logos are usually drawn for white.
        // eslint-disable-next-line @next/next/no-img-element -- client logos are org data on any host
        <img
          src={brand.logoUrl}
          alt=""
          className="max-h-10 max-w-[200px] object-contain dark:rounded-sm dark:bg-white dark:px-2 dark:py-1"
        />
      ) : (
        <>
          <InitialsTile brand={brand} />
          <span className="line-clamp-2 text-sm leading-[18px] font-semibold">{brand.name}</span>
        </>
      )}
    </Link>
  );
}

/** Square mark for the icon rail. */
export async function BrandMark() {
  const brand = await getBrand();
  if (!brand) return null;

  return (
    <Link href={ADMIN_HOME} aria-label={`${brand.name}, home`} title={brand.name} className="flex size-8 items-center justify-center">
      {brand.logoMarkUrl ? (
        // eslint-disable-next-line @next/next/no-img-element -- client logos are org data on any host
        <img src={brand.logoMarkUrl} alt="" className="size-8 object-contain dark:rounded-sm dark:bg-white dark:p-0.5" />
      ) : (
        <InitialsTile brand={brand} />
      )}
    </Link>
  );
}

// ───────────── Navigation for this client's modules ─────────────

export async function ModuleNav() {
  const ctx = await getOrgContext();
  if (ctx.status !== "ok") return <div className="flex-1" />;
  const access = deskAccess(ctx.roles, ctx.modules);
  if (!ctx.modules.includes("procurement")) return <SideNav modules={ctx.modules} access={access} />;
  // Heads a department? ("My department"), and how much waits for them. The
  // badges are a TanStack query from here on (this is its first answer).
  const supabase = await createClient({ orgId: ctx.brand.id });
  const [headed, badges] = await Promise.all([
    supabase.from("departments").select("id").eq("organization_id", ctx.brand.id).eq("head_user_id", ctx.user.id).limit(1),
    loadNavBadges(ctx),
  ]);
  const queries = makeQueryClient();
  queries.setQueryData(qk.navBadges(ctx.brand.id), badges);
  return (
    <HydrationBoundary state={dehydrate(queries)}>
      <SideNav modules={ctx.modules} access={{ ...access, hod: (headed.data ?? []).length > 0 }} badgesFor={ctx.brand.id} />
    </HydrationBoundary>
  );
}

// ───────────── About (licence and support) ─────────────

/** What the About box shows: from the client's own record (there are no
 *  licence fields yet; owner, 09-12-2026). One read per request. */
const loadAbout = cache(async (): Promise<AboutInfo | null> => {
  const ctx = await getOrgContext();
  if (ctx.status !== "ok") return null;
  const supabase = await createClient({ orgId: ctx.brand.id });
  const [org, origin] = await Promise.all([
    supabase.from("organizations").select("created_at").eq("id", ctx.brand.id).maybeSingle(),
    requestOrigin(),
  ]);
  return {
    orgName: ctx.brand.name,
    address: origin.replace(/^https?:\/\//, ""),
    status: ctx.brand.status === "suspended" ? "Paused" : "Active",
    clientSince: org.data?.created_at ? formatDate(org.data.created_at, ctx.timeZone) : null,
  };
});

/** Sidebar foot: the i button beside the AssetNXG logo. */
export async function SidebarAbout() {
  const about = await loadAbout();
  return about ? <AboutButton info={about} /> : null;
}

// ───────────── Header ─────────────

/** Header right, before the account menu: search, Create (Admins),
 *  notifications. Only for people who use the desk. */
export async function HeaderActions() {
  const ctx = await getOrgContext();
  if (ctx.status !== "ok") return null;
  const access = deskAccess(ctx.roles, ctx.modules);
  if (!canUseDesk(access)) return null;

  // The bell is a TanStack query from here on; this is its first answer.
  const supabase = await createClient({ orgId: ctx.brand.id });
  const queries = makeQueryClient();
  queries.setQueryData(qk.bell(ctx.brand.id), await loadBell(supabase, ctx.brand.id, ctx.user.id));

  return (
    <HydrationBoundary state={dehydrate(queries)}>
      <CommandPalette modules={ctx.modules} access={access} />
      {access.admin && <CreateMenu modules={ctx.modules} />}
      {ctx.modules.includes("ai_assistant") && canUseAssistant(access) && <AssistantLauncher timeZone={ctx.timeZone} />}
      <NotificationBell
        userId={ctx.user.id}
        orgId={ctx.brand.id}
        timeZone={ctx.timeZone}
        who={{ admin: access.admin, procurement: access.procurement }}
      />
    </HydrationBoundary>
  );
}

/** Header right: the account menu. */
export async function HeaderAccount() {
  const ctx = await getOrgContext();
  if (ctx.status !== "ok") return null;
  const about = await loadAbout();
  if (!about) return null;

  return (
    <AccountMenu
      account={{
        name: ctx.user.fullName ?? ctx.user.email ?? "You",
        email: ctx.user.email,
        roleLabel: roleSummary(ctx.roles),
        orgName: ctx.brand.name,
      }}
      about={about}
      canSwitch={hasBothWorkspaces(ctx)}
    />
  );
}

// ───────────── Access gate ─────────────

/**
 * The real access check for every admin page (the proxy only redirects
 * optimistically). Admins see the page; everyone else gets a plain reason.
 * Pages and Server Actions still check again for their own data (and RLS
 * checks every row).
 */
export async function AdminGate({ children }: { children: ReactNode }) {
  const ctx = await getOrgContext();

  switch (ctx.status) {
    case "signed-out":
      redirect("/sign-in?next=/admin");
    case "no-organisation":
      // The console's address has no client: its home is the console.
      if (await isConsoleRequest()) redirect("/console");
      return (
        <GateNotice title="This address is not linked to an organisation">
          Open AssetNXG at your organisation&apos;s address, for example{" "}
          <span className="id">soms.assetnxg.app</span>.
        </GateNotice>
      );
    case "unknown-organisation":
      return (
        <GateNotice title="Organisation not found">
          There is no organisation at this address (<span className="id">{ctx.slug}</span>). Check
          the link you were given.
        </GateNotice>
      );
    case "suspended":
      return (
        <GateNotice title="This account is paused">
          {ctx.brand.name} is paused at the moment. Contact AssetNXG support at{" "}
          <a href="mailto:support@assetnxg.app">support@assetnxg.app</a>.
        </GateNotice>
      );
    case "not-a-member":
      return (
        <GateNotice title="No access">
          Your account does not have access to {ctx.brand.name}. Ask its Admin to add you.
        </GateNotice>
      );
    case "ok":
      // Admins have the whole desk; every other staff member has the desk for
      // procurement (owner, 02-12-2026), and each page checks its own
      // audience. Guests, and staff of a client without procurement, use the
      // field app.
      if (!canUseDesk(deskAccess(ctx.roles, ctx.modules))) redirect("/mobile");
      return (
        <OrgFormatProvider currency={ctx.currency} locale={ctx.locale} timeZone={ctx.timeZone}>
          <MyCheckIn
            orgId={ctx.brand.id}
            userId={ctx.user.id}
            timeZone={ctx.timeZone}
            // Checking out is done on the phone by people who have Mobile (owner, 02-12-2026).
            onPhone={hasBothWorkspaces(ctx) && (await getDevice()) === "pointer"}
          />
          {children}
        </OrgFormatProvider>
      );
  }
}

/** The bar shown while I am checked in to a room. */
async function MyCheckIn({ orgId, userId, timeZone, onPhone }: { orgId: string; userId: string; timeZone: string; onPhone: boolean }) {
  const supabase = await createClient({ orgId });
  const { data } = await supabase
    .from("room_access_logs")
    .select("checked_in_at, room_id")
    .eq("organization_id", orgId)
    .eq("user_id", userId)
    .is("checked_out_at", null)
    .maybeSingle();
  if (!data) return null;
  const room = await supabase.from("rooms").select("name").eq("id", data.room_id).maybeSingle();
  return <CheckedInBar room={room.data?.name ?? "a room"} since={formatTime(data.checked_in_at, timeZone)} onPhone={onPhone} />;
}

function GateNotice({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2 px-(--gutter) pt-10">
      <h1 className="text-page">{title}</h1>
      <p className="max-w-prose text-text-2">{children}</p>
    </div>
  );
}
