import { Suspense } from "react";
import { QueryProvider } from "@/components/query-provider";
import { AppShell } from "@/components/shell/app-shell";
import {
  AdminGate,
  BrandMark,
  BrandWide,
  HeaderAccount,
  HeaderActions,
  ModuleNav,
  SidebarAbout,
} from "@/components/shell/shell-parts";
import { PageSkeleton, Skel } from "@/components/shell/page-skeleton";
import { SideNavSkeleton } from "@/components/shell/side-nav";
import { SectionErrorBoundary } from "@/components/ui/error-fallback";

// The shell (sidebar, header, navigation) prerenders as the static frame;
// everything that depends on the host or session streams in behind its own
// Suspense boundary. TanStack Query holds the data the browser keeps
// between pages (CLAUDE.md, Architecture).
export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <QueryProvider>
    <AppShell
      brandWide={
        <Suspense fallback={<Skel className="h-8 w-40" />}>
          <BrandWide />
        </Suspense>
      }
      brandMark={
        <Suspense fallback={<Skel className="size-8" />}>
          <BrandMark />
        </Suspense>
      }
      nav={
        <Suspense fallback={<SideNavSkeleton />}>
          <ModuleNav />
        </Suspense>
      }
      about={
        <Suspense fallback={<Skel className="size-8" />}>
          <SidebarAbout />
        </Suspense>
      }
      actions={
        <Suspense fallback={<Skel className="h-[34px] w-[clamp(200px,24vw,340px)] max-lg:w-10" />}>
          <HeaderActions />
        </Suspense>
      }
      account={
        <Suspense fallback={<Skel className="h-9 w-9 rounded-full lg:w-48 lg:rounded-sm" />}>
          <HeaderAccount />
        </Suspense>
      }
    >
      {/* A failed page (often a dropped connection) shows "Try again" here;
          the sidebar and header stay usable. */}
      <SectionErrorBoundary>
        <Suspense fallback={<PageSkeleton />}>
          <AdminGate>{children}</AdminGate>
        </Suspense>
      </SectionErrorBoundary>
    </AppShell>
    </QueryProvider>
  );
}
