"use client";

import { useState } from "react";
import { Check, Copy, Info } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export const SUPPORT_EMAIL = "support@assetnxg.app";

/** What the About box shows for this client (owner, 09-12-2026: the
 *  licence from what the app holds; there are no licence fields yet). */
export type AboutInfo = {
  orgName: string;
  /** e.g. demo.assetnxg.app */
  address: string;
  status: "Active" | "Paused";
  /** DD-MM-YYYY, or null when unknown. */
  clientSince: string | null;
  /** Labels of the modules switched on, in menu order. */
  modules: string[];
};

/** The i button beside the AssetNXG logo at the foot of the sidebar. */
export function AboutButton({ info }: { info: AboutInfo }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="ghost" size="icon" className="size-8 flex-none text-text-3 hover:text-text" aria-label="About AssetNXG: licence and support" title="About AssetNXG" onClick={() => setOpen(true)}>
        <Info aria-hidden className="size-[18px]" />
      </Button>
      <AboutDialog open={open} onOpenChange={setOpen} info={info} />
    </>
  );
}

/** Licence, support and who makes AssetNXG. Opened from the sidebar's i
 *  button and from the account menu's Help and About. In the console there
 *  is no client, so no licence (`info` null). */
export function AboutDialog({ open, onOpenChange, info }: { open: boolean; onOpenChange: (open: boolean) => void; info: AboutInfo | null }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(SUPPORT_EMAIL);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked: the address is on screen to copy by hand.
    }
  }

  const rows: [string, string][] = !info ? [] : [
    ["Licensed to", info.orgName],
    ["Address", info.address],
    ["Status", info.status],
    ...(info.clientSince ? ([["Client since", info.clientSince]] as [string, string][]) : []),
    ["Modules", info.modules.length ? info.modules.join(", ") : "Core features only"],
  ];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="md">
        <DialogHeader>
          <DialogTitle className="text-card-title">About AssetNXG</DialogTitle>
          <DialogDescription>{info ? `Licence and support for ${info.orgName}.` : "Support, and who makes AssetNXG."}</DialogDescription>
        </DialogHeader>

        {info && (
          <section aria-labelledby="about-licence" className="flex flex-col gap-2">
            <h3 id="about-licence" className="text-[13px] font-semibold">
              Licence
            </h3>
            <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1.5 rounded-sm border border-border px-3 py-2.5 text-small">
              {rows.map(([label, value]) => (
                <div key={label} className="contents">
                  <dt className="text-text-3">{label}</dt>
                  <dd className="min-w-0 break-words">{value}</dd>
                </div>
              ))}
            </dl>
          </section>
        )}

        <section aria-labelledby="about-support" className="flex flex-col gap-2">
          <h3 id="about-support" className="text-[13px] font-semibold">
            Support
          </h3>
          <div className="flex items-center justify-between gap-3 rounded-sm border border-border bg-sunken px-3 py-2">
            <a href={`mailto:${SUPPORT_EMAIL}`} className="truncate">
              {SUPPORT_EMAIL}
            </a>
            <Button variant="ghost" size="sm" onClick={copy}>
              {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
              {copied ? "Copied" : "Copy"}
            </Button>
          </div>
          <span role="status" className="sr-only">
            {copied ? "Support email copied" : ""}
          </span>
        </section>

        {/* The logos sit on white so their dark letters read in dark mode too. */}
        <div className="grid grid-cols-2 gap-3">
          <figure className="m-0 flex flex-col items-center gap-2 rounded-sm border border-border bg-white px-3 py-3 text-center">
            <figcaption className="text-caption text-[#4A5568]">A product by</figcaption>
            {/* eslint-disable-next-line @next/next/no-img-element -- a small fixed logo */}
            <img src="/brand/pmv-logo.png" alt="PMV Maritime Solutions" width={88} height={88} className="size-[88px] object-contain" />
          </figure>
          <figure className="m-0 flex flex-col items-center gap-2 rounded-sm border border-border bg-white px-3 py-3 text-center">
            <figcaption className="text-caption text-[#4A5568]">Powered by</figcaption>
            {/* eslint-disable-next-line @next/next/no-img-element -- a small fixed logo */}
            <img src="/brand/hms-logo.svg" alt="" width={70} height={62} className="h-[62px] w-auto object-contain" />
            <span className="text-[13px] font-semibold text-[#102784]">HMS Digital Solutions</span>
          </figure>
        </div>

        <DialogFooter>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
