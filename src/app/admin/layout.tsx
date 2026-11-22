import { Suspense } from "react";
import { AppShell } from "@/components/shell/app-shell";
import {
  AdminGate,
  BrandMark,
  BrandWide,
  HeaderAccount,
  HeaderActions,
  ModuleNav,
  SidebarMe,
} from "@/components/shell/shell-parts";
import { PageSkeleton, Skel } from "@/components/shell/page-skeleton";
import { SideNavSkeleton } from "@/components/shell/side-nav";
import { SectionErrorBoundary } from "@/components/ui/error-fallback";

// The shell (sidebar, header, navigation) prerenders as the static frame;
// everything that depends on the host or session streams in behind its own
// Suspense boundary.
export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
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
      me={
        <Suspense fallback={<Skel className="mx-2 my-1.5 h-7 w-36 rail:w-7" />}>
          <SidebarMe />
        </Suspense>
      }
      actions={
        <Suspense fallback={<Skel className="h-[34px] w-[clamp(200px,24vw,340px)] max-lg:w-10" />}>
          <HeaderActions />
        </Suspense>
      }
      account={
        <Suspense fallback={<Skel className="size-7 rounded-full" />}>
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
  );
}
