import { Suspense, type ReactNode } from "react";
import { AssetnxgLogo } from "@/components/shell/assetnxg-logo";
import { getBrand, isConsoleRequest, type Brand } from "@/lib/auth";
import { initials } from "@/lib/initials";

// Sign-in and the other signed-out pages (owner, 09-12-2026). Left, from
// 768px: the sea photo under a blue overlay, with the client's logo at the
// top (on a white tile, so any logo reads) and a line about who it is for
// below it, in the open sky; the lower half is left to the ship.
// Right: the form on white, and "Powered by" with the AssetNXG logo below
// it. On phones the photo is left out and the client's logo sits above the
// form. On the console's address the brand is AssetNXG itself.
export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="grid min-h-dvh grid-cols-1 bg-surface md:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
      <aside className="relative isolate hidden overflow-hidden text-white md:flex md:flex-col md:justify-start md:gap-[clamp(40px,9vh,96px)] md:p-[clamp(28px,4vw,56px)]">
        {/* eslint-disable-next-line @next/next/no-img-element -- a fixed decorative photo, already sized */}
        <img src="/brand/sign-in-sea.webp" alt="" fetchPriority="high" className="absolute inset-0 -z-20 size-full object-cover object-[70%_center]" />
        <div aria-hidden className="absolute inset-0 -z-10 bg-[linear-gradient(160deg,rgba(3,25,74,0.9)_0%,rgba(2,70,190,0.62)_45%,rgba(2,117,254,0.28)_100%)]" />
        <Suspense fallback={<span aria-hidden className="block h-16 w-56 animate-pulse rounded-md bg-white/20" />}>
          <PhotoSide />
        </Suspense>
      </aside>
      <main id="main" className="flex min-w-0 flex-col px-4 py-[clamp(24px,4vw,56px)]">
        <div className="md:hidden">
          <Suspense fallback={<span aria-hidden className="block h-12 w-48 animate-pulse rounded-sm bg-skel" />}>
            <PhoneBrand />
          </Suspense>
        </div>
        <div className="flex flex-1 items-start justify-center pt-8 md:items-center md:pt-0">
          <div className="flex w-full max-w-[400px] flex-col gap-5">{children}</div>
        </div>
        <footer className="mx-auto flex w-full max-w-[400px] items-center gap-2 pt-10 text-caption text-text-3">
          Powered by <AssetnxgLogo className="h-[18px] w-auto text-text" />
        </footer>
      </main>
    </div>
  );
}

/** The client's logo, or its initials and name when it has none. `onPhoto`:
 *  on the photo (white tile); otherwise on the page. */
function ClientMark({ brand, onPhoto }: { brand: Brand; onPhoto: boolean }) {
  if (brand.logoUrl) {
    return (
      <span className={onPhoto ? "inline-flex w-fit rounded-md bg-white px-4 py-3 shadow-2" : "inline-flex"}>
        {/* eslint-disable-next-line @next/next/no-img-element -- client logos are org data in Supabase Storage */}
        <img src={brand.logoUrl} alt={brand.name} className="max-h-12 max-w-[240px] object-contain" />
      </span>
    );
  }
  return (
    <span className="flex items-center gap-3">
      <span
        aria-hidden
        className={
          onPhoto
            ? "inline-flex size-12 flex-none items-center justify-center rounded-md bg-white text-base font-semibold text-[#03194A] shadow-2"
            : "inline-flex size-10 flex-none items-center justify-center rounded-md bg-text text-sm font-semibold text-surface"
        }
      >
        {initials(brand.name)}
      </span>
      <span className={onPhoto ? "text-xl leading-snug font-semibold" : "text-base leading-snug font-semibold"}>{brand.name}</span>
    </span>
  );
}

async function PhotoSide() {
  if (await isConsoleRequest()) {
    return (
      <>
        <span className="text-[22px] font-semibold">AssetNXG Console</span>
        <p className="m-0 max-w-[400px] text-[clamp(22px,2.2vw,30px)] leading-tight font-semibold">Clients, modules and support, for the AssetNXG team.</p>
      </>
    );
  }
  const brand = await getBrand();
  if (!brand) return <span className="text-[22px] font-semibold">AssetNXG</span>;
  return (
    <>
      <ClientMark brand={brand} onPhoto />
      <div className="flex max-w-[420px] flex-col gap-2">
        <p className="m-0 text-[clamp(24px,2.4vw,34px)] leading-tight font-semibold">Facilities and assets, in one place.</p>
        <p className="m-0 text-body text-white/85">For the staff of {brand.name}.</p>
      </div>
    </>
  );
}

async function PhoneBrand() {
  if (await isConsoleRequest()) return <span className="text-lg font-semibold">AssetNXG Console</span>;
  const brand = await getBrand();
  if (!brand) return <span className="text-lg font-semibold">AssetNXG</span>;
  return <ClientMark brand={brand} onPhoto={false} />;
}
