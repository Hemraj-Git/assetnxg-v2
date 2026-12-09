"use client";

import { useState, type ReactNode } from "react";
import { Menu, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLocalPreference } from "@/lib/use-local-preference";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { AssetnxgLogo } from "./assetnxg-logo";
import { Breadcrumbs } from "./breadcrumbs";
import { ShellNavContext } from "./shell-context";

const COLLAPSE_KEY = "assetnxg-sidebar-collapsed";

type Slots = {
  /** Client logo, wide (expanded sidebar and phone menu). */
  brandWide: ReactNode;
  /** Client logo mark (icon rail). */
  brandMark: ReactNode;
  /** Navigation for this client's modules (sidebar and phone sheet). */
  nav: ReactNode;
  /** Sidebar foot, beside the AssetNXG logo: the About (i) button. */
  about?: ReactNode;
  /** Header right, before the account: search, Create, notifications. */
  actions?: ReactNode;
  /** Account menu with the signed-in person, header right. */
  account: ReactNode;
  children: ReactNode;
};

// Canvas · App shell.
//   ≥1280px   sidebar 248px, can be collapsed to the rail
//   1024–1279 icon rail 64px
//   <1024px   sidebar becomes a sheet behind the menu button
export function AppShell({ brandWide, brandMark, nav, about, actions, account, children }: Slots) {
  // Remembered per device; expanded on the server and until storage is read.
  const [collapsedFlag, setCollapsedFlag] = useLocalPreference(
    COLLAPSE_KEY,
    (raw) => (raw === "1" ? "1" : "0"),
    "0",
  );
  const collapsed = collapsedFlag === "1";
  const [navOpen, setNavOpen] = useState(false);

  function toggleCollapsed() {
    setCollapsedFlag(collapsed ? "0" : "1");
  }

  return (
    <ShellNavContext value={{ closeNav: () => setNavOpen(false) }}>
    <div className="relative flex h-dvh min-h-[560px] overflow-hidden bg-bg print:block print:h-auto print:min-h-0 print:overflow-visible print:bg-white">
      <a
        href="#main"
        className="absolute top-2 left-2 z-100 -translate-y-[200%] rounded-sm bg-primary px-3 py-2 text-on-primary no-underline focus:translate-y-0"
      >
        Skip to content
      </a>

      <aside
        data-sidebar="desktop"
        data-collapsed={collapsed}
        aria-label="Main navigation"
        className="z-(--z-sidebar) hidden print:hidden! w-(--sidebar-w) flex-none flex-col border-r border-border bg-surface transition-[width] duration-(--dur-3) ease-standard lg:flex rail:w-(--rail-w)"
      >
        <div className="flex h-[72px] flex-none items-center border-b border-border px-4 rail:justify-center rail:px-0">
          <div className="min-w-0 rail:hidden">{brandWide}</div>
          <div className="hidden rail:flex">{brandMark}</div>
        </div>
        {nav}
        <SidebarFoot about={about} />
      </aside>

      {/* Phone and tablet: the same navigation in a sheet. */}
      <Sheet open={navOpen} onOpenChange={setNavOpen}>
        <SheetContent
          side="left"
          className="w-[min(300px,86vw)] max-w-none gap-0 p-0 sm:max-w-none lg:hidden"
        >
          <SheetTitle className="sr-only">Navigation</SheetTitle>
          <div className="flex h-[72px] flex-none items-center border-b border-border pr-12 pl-4">
            {brandWide}
          </div>
          {nav}
          <SidebarFoot about={about} />
        </SheetContent>
      </Sheet>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="z-(--z-header) flex print:hidden! h-14 flex-none items-center gap-2 border-b border-border bg-surface pr-(--gutter) pl-4 max-md:h-13 max-md:gap-1 max-md:px-2">
          <Button
            variant="ghost"
            size="icon"
            className="lg:hidden"
            aria-label="Open navigation"
            onClick={() => setNavOpen(true)}
          >
            <Menu aria-hidden className="size-5" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="hidden xl:inline-flex"
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-pressed={collapsed}
            onClick={toggleCollapsed}
          >
            {collapsed ? (
              <PanelLeftOpen aria-hidden className="size-5" />
            ) : (
              <PanelLeftClose aria-hidden className="size-5" />
            )}
          </Button>
          <Breadcrumbs />
          <span className="flex-1" />
          {actions}
          {account}
        </header>

        <main id="main" tabIndex={-1} className="min-w-0 flex-1 overflow-auto outline-none print:overflow-visible">
          {children}
        </main>
      </div>
    </div>
    </ShellNavContext>
  );
}

// The product's own logo at the foot of the sidebar, with the About (i)
// button beside it (owner, 09-12-2026); the signed-in person is in the
// header. The client's logo stays at the top.
function SidebarFoot({ about }: { about?: ReactNode }) {
  return (
    <div className="flex flex-none items-center justify-between gap-2 border-t border-border py-3 pr-3 pl-5 text-text rail:flex-col rail:justify-center rail:gap-1 rail:px-0">
      <AssetnxgLogo className="h-6 w-auto rail:hidden" />
      <AssetnxgLogo variant="mark" className="hidden size-7 rail:block" />
      {about}
    </div>
  );
}
