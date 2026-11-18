import type { Metadata } from "next";
import Link from "next/link";
import { PageBody, PageHeader } from "@/components/shell/page-header";
import { requireAdmin } from "@/lib/auth";
import type { QrKind } from "@/lib/qr";
import { cn } from "cn";
import { loadQrChoices } from "./data";
import { QrChooser } from "./qr-chooser";

export const metadata: Metadata = { title: "QR codes" };

// QR labels (02 "QR codes"; canvas QR print wizard): room placards and asset
// labels, chosen in bulk, printed on true A4 sheets or downloaded as a PDF.
// Each label links to /qr/<key> on this client's address.
export default async function QrCodesPage({ searchParams }: PageProps<"/admin/qr-codes">) {
  const { ctx, supabase } = await requireAdmin();
  const query = await searchParams;
  const kind: QrKind = query.kind === "room" ? "room" : "asset";

  const [choices, buildings, categories] = await Promise.all([
    loadQrChoices(supabase, ctx.brand.id, kind),
    supabase.from("buildings").select("id, name").eq("organization_id", ctx.brand.id),
    supabase.from("categories").select("id, name").eq("organization_id", ctx.brand.id),
  ]);
  const byName = <T extends { name: string }>(a: T, b: T) => a.name.localeCompare(b.name, "en", { sensitivity: "base" });

  const tabs: { key: QrKind; label: string }[] = [
    { key: "asset", label: "Asset labels" },
    { key: "room", label: "Room placards" },
  ];

  return (
    <PageBody>
      <PageHeader
        title="QR codes"
        description="Print QR labels for assets and placards for rooms. Scanning one opens that asset or room; signed-out visitors see only its name and number."
      />
      <nav aria-label="Label kind" className="flex gap-1 overflow-x-auto border-b border-border">
        {tabs.map((t) => (
          <Link
            key={t.key}
            href={`/admin/qr-codes?kind=${t.key}`}
            aria-current={kind === t.key ? "page" : undefined}
            className={cn(
              "-mb-px flex-none border-b-2 px-3 py-2 text-[13.5px] font-medium no-underline",
              kind === t.key ? "border-primary text-text" : "border-transparent text-text-2 hover:border-border-strong hover:text-text",
            )}
          >
            {t.label}
          </Link>
        ))}
      </nav>
      <QrChooser
        key={kind}
        kind={kind}
        choices={choices}
        buildings={(buildings.data ?? []).map((b) => ({ id: b.id, name: b.name })).sort(byName)}
        categories={(categories.data ?? []).map((c) => ({ id: c.id, name: c.name })).sort(byName)}
        timeZone={ctx.timeZone}
      />
    </PageBody>
  );
}
