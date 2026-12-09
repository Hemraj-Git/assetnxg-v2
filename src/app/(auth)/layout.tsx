import { Suspense, type ReactNode } from "react";
import { AssetnxgLogo } from "@/components/shell/assetnxg-logo";
import { getBrand, isConsoleRequest } from "@/lib/auth";
import { initials } from "@/lib/initials";

// Sign-in and the other signed-out pages (owner, 09-12-2026). Left, from
// 768px: the sea photo under a blue overlay, with the AssetNXG logo and the
// product line at the top, in the open sky; the lower half is left to the
// ship. Right: the client's logo above the form, on white. On phones the
// photo is left out. On the console's address the right says AssetNXG
// Console instead of a client.
export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="grid min-h-dvh grid-cols-1 bg-surface md:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
      <aside className="relative isolate hidden overflow-hidden text-white md:flex md:flex-col md:justify-start md:gap-[clamp(40px,9vh,96px)] md:p-[clamp(28px,4vw,56px)]">
        {/* eslint-disable-next-line @next/next/no-img-element -- a fixed decorative photo, already sized */}
        <img src="/brand/sign-in-sea.webp" alt="" fetchPriority="high" className="absolute inset-0 -z-20 size-full object-cover object-[70%_center]" />
        <div aria-hidden className="absolute inset-0 -z-10 bg-[linear-gradient(160deg,rgba(3,25,74,0.9)_0%,rgba(2,70,190,0.62)_45%,rgba(2,117,254,0.28)_100%)]" />
        {/* A darker foot, so the credits read even over the ship's wake. */}
        <div aria-hidden className="absolute inset-x-0 bottom-0 -z-10 h-40 bg-[linear-gradient(to_top,rgba(3,25,74,0.75),rgba(3,25,74,0))]" />
        <AssetnxgLogo className="h-9 w-auto self-start text-white" />
        <div className="flex max-w-[460px] flex-col gap-3">
          <p className="m-0 flex flex-col text-[clamp(24px,2.4vw,34px)] leading-tight font-semibold">
            <span>Every Asset.</span>
            <span>Every Operation.</span>
            <span>One Platform.</span>
          </p>
          <p className="m-0 text-body text-white/85">Bringing asset management, maintenance and procurement together for smarter, more efficient operations.</p>
        </div>
        {/* Who makes it, at the foot of the photo (owner, 09-12-2026): one
            line on wide screens, stacked when the photo side is narrow. */}
        <p className="m-0 mt-auto flex flex-col gap-1 text-small text-white/85 lg:flex-row lg:gap-2">
          <span>
            A product of <b className="font-semibold text-white">PMV</b>
          </span>
          <span aria-hidden className="hidden lg:inline">
            ·
          </span>
          <span>
            Powered by <b className="font-semibold text-white">HMS Digital Solutions</b>
          </span>
        </p>
      </aside>
      <main id="main" className="flex min-w-0 flex-col items-center justify-start px-4 py-[clamp(24px,4vw,56px)] md:justify-center">
        <div className="flex w-full max-w-[400px] flex-col gap-8">
          <Suspense fallback={<span aria-hidden className="block h-12 w-48 animate-pulse rounded-sm bg-skel" />}>
            <ClientBrand />
          </Suspense>
          <div className="flex flex-col gap-5">{children}</div>
        </div>
      </main>
    </div>
  );
}

/** Above the form: the client's logo, or its initials and name when it has
 *  none; on the console's address, AssetNXG Console. */
async function ClientBrand() {
  if (await isConsoleRequest()) return <span className="text-lg font-semibold">AssetNXG Console</span>;
  const brand = await getBrand();
  if (!brand) return null;
  if (brand.logoUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- client logos are org data in Supabase Storage
      <img src={brand.logoUrl} alt={brand.name} className="max-h-14 max-w-[260px] self-start object-contain dark:rounded-sm dark:bg-white dark:px-2 dark:py-1" />
    );
  }
  return (
    <span className="flex items-center gap-3">
      <span aria-hidden className="inline-flex size-11 flex-none items-center justify-center rounded-md bg-text text-sm font-semibold text-surface">
        {initials(brand.name)}
      </span>
      <span className="text-lg leading-snug font-semibold">{brand.name}</span>
    </span>
  );
}
