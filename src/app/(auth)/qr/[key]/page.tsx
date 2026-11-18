import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Alert } from "@/components/ui/alert";
import { buttonVariants } from "@/components/ui/button";
import { getBrand, getOrgContext, isAdmin } from "@/lib/auth";
import { lookupQrTarget } from "@/lib/qr-target";

export const metadata: Metadata = { title: "Scanned QR code" };

type Props = { params: Promise<{ key: string }> };

// Where a printed QR label leads (02 "QR codes": /qr → the field app's room
// or asset screen). Before signing in, a scan shows only the name and number
// (03 §11). Admins can open the record on the desk; the field app's screens
// (report a problem, check in) arrive with the field app.
export default function QrLandingPage({ params }: Props) {
  return (
    <Suspense fallback={<span aria-hidden className="block h-48 animate-pulse rounded-md bg-skel" />}>
      <Landing params={params} />
    </Suspense>
  );
}

async function Landing({ params }: Props) {
  const { key } = await params;
  const brand = await getBrand();
  if (!brand) {
    return (
      <Alert tone="warning" title="This address is not linked to an organisation.">
        Check the label you scanned.
      </Alert>
    );
  }

  const target = brand.status === "active" ? await lookupQrTarget(brand.slug, key) : null;
  if (!target) {
    return (
      <>
        <h1 className="text-page">QR code not recognised</h1>
        <Alert tone="warning" title="This label doesn't match anything here.">
          It may belong to another organisation, or the item was removed. Tell the facility team about it.
        </Alert>
      </>
    );
  }

  const ctx = await getOrgContext();
  const kindLabel = target.kind === "room" ? "Room" : "Asset";
  const deskHref =
    target.kind === "asset" ? `/admin/assets/${target.code}` : `/admin/locations/rooms?q=${encodeURIComponent(target.code)}`;

  return (
    <>
      <div className="flex flex-col gap-1.5">
        <span className="text-xs font-medium text-text-3 uppercase">{kindLabel} · you scanned</span>
        <h1 className="text-page">{target.name}</h1>
        <span className="id text-[13px] text-text-2">{target.code}</span>
      </div>

      {ctx.status === "ok" ? (
        isAdmin(ctx.roles) ? (
          <Link href={deskHref} className={buttonVariants({ className: "w-fit" })}>
            Open {target.code}
          </Link>
        ) : (
          <Alert tone="info" title="Reporting a problem from a scan comes with the field app.">
            Until then, tell the facility team about {target.name} ({target.code}).
          </Alert>
        )
      ) : (
        <>
          <p className="text-small text-text-2">Sign in to see more about this {target.kind}.</p>
          <Link href={`/sign-in?next=${encodeURIComponent(`/qr/${key}`)}`} className={buttonVariants({ className: "w-fit" })}>
            Sign in
          </Link>
        </>
      )}
    </>
  );
}
