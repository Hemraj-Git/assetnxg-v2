import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Boxes, ChevronRight, DoorOpen, Search } from "lucide-react";
import { EmptyState, IdText, ScreenHeader } from "@/components/field";
import { requireField } from "../field-context";
import { FieldSkeleton } from "../field-skeleton";
import { PickSearch } from "./pick-search";

export const metadata: Metadata = { title: "Pick" };

// Choosing a room or an asset by hand (v1 PickScreen), when there's no label
// to scan. ?what=room|asset&q=…
export default function PickPage({ searchParams }: PageProps<"/mobile/pick">) {
  return (
    <Suspense fallback={<FieldSkeleton />}>
      <PickList searchParams={searchParams} />
    </Suspense>
  );
}

async function PickList({ searchParams }: Pick<PageProps<"/mobile/pick">, "searchParams">) {
  const query = await searchParams;
  const what = query.what === "asset" ? "asset" : "room";
  const q = typeof query.q === "string" ? query.q.slice(0, 60) : "";
  const { ctx, supabase } = await requireField({ next: `/mobile/pick?what=${what}` });
  const { data } = await supabase.rpc("field_find", { p_org: ctx.brand.id, p_kind: what, p_q: q });
  const list = data ?? [];
  const Icon = what === "room" ? DoorOpen : Boxes;
  return (
    <>
      <ScreenHeader kicker="Scan" title={what === "room" ? "Pick a room" : "Pick an asset"} backHref="/mobile/scan" />
      <main className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4 [&>*]:shrink-0">
        <PickSearch what={what} q={q} />
        {list.length === 0 ? (
          <EmptyState icon={Search} title="Nothing found">
            {q ? `No ${what === "room" ? "room" : "asset"} matches “${q}”.` : `There are no ${what === "room" ? "rooms" : "assets"} yet.`}
          </EmptyState>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {list.map((x) => (
              <li key={x.id}>
                <Link
                  href={`/mobile/${what === "room" ? "rooms" : "assets"}/${x.id}`}
                  className="flex min-h-14 items-center gap-3 rounded-[14px] border border-border bg-surface px-4 py-3 text-text no-underline shadow-1 hover:border-border-strong"
                >
                  <Icon className="h-5 w-5 shrink-0 text-primary" strokeWidth={2} aria-hidden />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-[17px] font-semibold">{x.name}</span>
                    <span className="truncate text-sm text-text-2">
                      <IdText>{x.code}</IdText> · {x.place}
                    </span>
                  </span>
                  <ChevronRight className="h-5 w-5 text-text-2" strokeWidth={2} aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        )}
        {list.length === 50 ? <p className="m-0 text-center text-sm text-text-3">Showing the first 50. Type more to narrow it down.</p> : null}
      </main>
    </>
  );
}
