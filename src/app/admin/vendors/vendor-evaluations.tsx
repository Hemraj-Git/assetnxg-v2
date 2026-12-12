"use client";

import { useOrgTimeZone } from "@/components/org-format";
import { TriangleAlert } from "lucide-react";
import { formatDate } from "@/lib/dates";
import { CRITERIA, CRITERION_LABEL, lowCriteria, vendorScore } from "@/lib/payments";
import type { Evaluation } from "@/lib/payments-server";

/** A vendor's ratings (owner, 01-12-2026): the average per criterion, and
 *  each order's evaluation. A low rating is flagged; nothing is blocked. */
export function VendorEvaluations({ list }: { list: Evaluation[] }) {
  const tz = useOrgTimeZone();
  const score = vendorScore(list.map((e) => e.ratings));
  if (!score) return <p className="text-small text-text-2">Not evaluated yet. A vendor is evaluated once a requisition is completed.</p>;
  return (
    <div className="flex flex-col gap-3">
      <p className="text-cell">
        <span className="font-semibold tabular-nums">{score.average.toFixed(2)}</span> of 5 over {score.count} {score.count === 1 ? "order" : "orders"}
      </p>
      <dl className="grid grid-cols-[1fr_max-content] gap-x-4 gap-y-1 text-small">
        {CRITERIA.map((c) => (
          <div key={c} className="contents">
            <dt className="text-text-2">{CRITERION_LABEL[c]}</dt>
            <dd className="tabular-nums">{score.by[c]?.toFixed(2) ?? "Not rated"}</dd>
          </div>
        ))}
      </dl>
      <ul className="flex flex-col divide-y divide-border">
        {list.map((e) => {
          const low = lowCriteria(e.ratings);
          return (
            <li key={e.id} className="flex flex-col gap-0.5 py-2 text-small">
              <span className="flex items-baseline justify-between gap-2">
                <span className="id">{e.poCode}</span>
                <span className="font-medium tabular-nums">{e.average.toFixed(2)}</span>
              </span>
              <span className="text-text-2">“{e.remarks}”</span>
              {low.length > 0 && (
                <span className="flex items-center gap-1 font-medium text-warning-ink">
                  <TriangleAlert aria-hidden className="size-3.5 flex-none" /> Rated 1 on {low.map((c) => CRITERION_LABEL[c]).join(", ")}
                </span>
              )}
              <span className="text-xs text-text-3">
                {e.evaluatedBy}, {formatDate(e.evaluatedAt, tz)}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
