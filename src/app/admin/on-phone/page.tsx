import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Smartphone } from "lucide-react";
import { HistoryBack } from "@/components/shell/history-back";
import { PageBody } from "@/components/shell/page-header";
import { QrSvg } from "@/components/qr/labels";
import { isAdmin, requireMember } from "@/lib/auth";
import { requestOrigin } from "@/lib/request-origin";
import { isMobilePath } from "@/lib/workspace";
import { getDevice } from "@/lib/workspace-server";

export const metadata: Metadata = { title: "Open on your phone" };

/** What the address is, in words. */
function what(path: string): { title: string; text: string } {
  if (path.startsWith("/mobile/jobs") || path.startsWith("/mobile/tasks") || path.startsWith("/mobile/cleaning"))
    return { title: "Open this job on your phone", text: "Jobs are done in Mobile. Scan this code with your phone's camera." };
  if (path.startsWith("/mobile/inspections")) return { title: "Open this inspection on your phone", text: "Inspections are done in Mobile. Scan this code with your phone's camera." };
  if (path.startsWith("/mobile/rooms") || path.startsWith("/mobile/pick")) return { title: "Check in on your phone", text: "Room check-in and check-out are in Mobile. Scan this code with your phone's camera." };
  if (path.startsWith("/mobile/scan")) return { title: "Scan with your phone", text: "QR codes are scanned in Mobile. Open it by scanning this code with your phone's camera." };
  if (path.startsWith("/mobile/purchases/payments")) return { title: "Open this payment on your phone", text: "Scan this code with your phone's camera to see and approve it." };
  return { title: "Open Mobile on your phone", text: "QR scan, room check-in, jobs and inspections are in Mobile. Scan this code with your phone's camera and sign in." };
}

// Field work opened on a computer (owner, 02-12-2026): jobs, inspections,
// scanning and check-in are done on the phone, so this offers the same
// address as a code to scan. On a phone or tablet it just goes there.
export default async function OnPhonePage({ searchParams }: PageProps<"/admin/on-phone">) {
  const { ctx } = await requireMember();
  if (isAdmin(ctx.roles)) redirect("/admin");
  const query = await searchParams;
  const to = isMobilePath(query.to) ? query.to : "/mobile";
  if ((await getDevice()) === "touch") redirect(to);
  const text = what(to);
  const link = `${(await requestOrigin()).replace(/\/+$/, "")}${to}`;
  return (
    <PageBody>
      <HistoryBack fallback="/admin" />
      <section className="mx-auto mt-4 flex w-full max-w-md flex-col items-start gap-4 rounded-lg border border-border bg-surface p-8">
        <Smartphone aria-hidden className="size-8 text-primary" />
        <div className="flex flex-col gap-2">
          <h1 className="text-page">{text.title}</h1>
          <p className="text-body text-text-2">{text.text}</p>
        </div>
        {/* White behind the code, so it scans in the dark theme too. */}
        <div className="rounded-md border border-border bg-white p-2">
          <QrSvg text={link} sizeMm={44} title={`QR code: ${text.title}`} />
        </div>
      </section>
    </PageBody>
  );
}
