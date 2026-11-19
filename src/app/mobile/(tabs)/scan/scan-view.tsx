"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Boxes, ChevronRight, DoorOpen, type LucideIcon } from "lucide-react";
import { Toast } from "@/components/field";
import { Viewfinder } from "@/components/field/Viewfinder";
import { parseScan, scanHref } from "@/lib/field-scan";

export function ScanView() {
  const router = useRouter();
  const [toast, setToast] = useState<string | null>(null);
  const read = (raw: string) => {
    const target = parseScan(raw, window.location.origin);
    if (target) router.push(scanHref(target));
    else setToast("That QR code isn't a room or asset label from here.");
  };
  return (
    <div className="flex flex-col gap-4 p-4">
      <Viewfinder onCode={read} />
      <div className="text-center">
        <p className="m-0 text-xl font-bold">Point at the QR code</p>
        <p className="m-0 text-base text-text-2">on a room door or an asset label</p>
      </div>
      <div className="flex flex-col gap-2.5">
        <h2 className="m-0 text-[13px] font-bold tracking-[0.06em] text-text-2 uppercase">Or choose by hand</h2>
        <PickLink icon={DoorOpen} label="Pick a room" detail="Check in, or report a problem there" href="/mobile/pick?what=room" />
        <PickLink icon={Boxes} label="Pick an asset" detail="See its details, report a breakdown" href="/mobile/pick?what=asset" />
      </div>
      {toast ? (
        <div className="pointer-events-none absolute inset-x-3 bottom-[calc(104px+env(safe-area-inset-bottom))] z-40">
          <div className="pointer-events-auto">
            <Toast tone="info" onDismiss={() => setToast(null)}>
              {toast}
            </Toast>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function PickLink({ icon: Icon, label, detail, href }: { icon: LucideIcon; label: string; detail: string; href: string }) {
  return (
    <Link href={href} className="flex min-h-16 w-full items-center gap-3 rounded-[14px] border border-border bg-surface px-4 py-3 text-left text-text no-underline shadow-1 transition hover:border-border-strong">
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary-weak">
        <Icon className="h-6 w-6 text-primary" strokeWidth={2} aria-hidden />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-[17px] font-semibold">{label}</span>
        <span className="text-sm text-text-2">{detail}</span>
      </span>
      <ChevronRight className="h-5 w-5 text-text-2" strokeWidth={2} aria-hidden />
    </Link>
  );
}
