"use client";

import { useState, useTransition } from "react";
import { CircleCheck, Star, TriangleAlert } from "lucide-react";
import { Button, Card, CardTitle, TextAreaField, Toast } from "@/components/field";
import type { ProcurementFile } from "@/lib/purchase-orders-server";
import { answerServiceCheck } from "@/lib/requisition-actions";
import { ProcurementFilesPanel } from "../../../admin/procurement/procurement-files-panel";

/** The requester checks a vendor's finished service (owner, 28-11-2026):
 *  "Work done" (remarks, photos, a 1-5 rating) or "Not satisfactory"
 *  (what is wrong, and photos). */
export function CheckWork({ checkId, poId, photos, where }: { checkId: string; poId: string; photos: ProcurementFile[]; where: string | null }) {
  const [remarks, setRemarks] = useState("");
  const [rating, setRating] = useState<number | null>(null);
  const [tried, setTried] = useState(false);
  const [toast, setToast] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  const [busy, start] = useTransition();

  const answer = (decision: "done" | "not_satisfactory") => {
    setTried(decision === "not_satisfactory");
    if (decision === "not_satisfactory" && !remarks.trim()) return;
    start(async () => {
      const r = await answerServiceCheck(checkId, decision, remarks, rating);
      setToast(r.error ? { tone: "error", text: r.error } : { tone: "success", text: r.success ?? "Done." });
    });
  };

  return (
    <Card className="border-primary/40">
      <CardTitle>Check the work</CardTitle>
      <p className="m-0 text-[15px] text-text-2">
        The vendor says the work is done{where ? ` in ${where}` : ""}. Have a look, add photos if you can, and say whether it is done properly.
      </p>
      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-medium text-text-2">Photos of the work</span>
        <ProcurementFilesPanel table="purchase_orders" recordId={poId} files={photos} kinds={["photo"]} canAdd photos />
      </div>
      <TextAreaField
        label="Remarks"
        rows={3}
        maxLength={1000}
        value={remarks}
        onChange={(e) => setRemarks(e.target.value)}
        hint="Needed if something isn't right: say what, so the vendor can fix it."
        error={tried && !remarks.trim() ? "Say what is wrong." : undefined}
      />
      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-medium text-text-2">How was it? (optional)</span>
        <div className="flex gap-1" role="radiogroup" aria-label="Rating, 1 to 5">
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={rating === n}
              aria-label={`${n} of 5`}
              onClick={() => setRating(rating === n ? null : n)}
              className="flex size-11 items-center justify-center rounded-md hover:bg-sunken"
            >
              <Star aria-hidden className={rating !== null && n <= rating ? "size-6 fill-current text-warning" : "size-6 text-text-3"} />
            </button>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Button variant="secondary" icon={TriangleAlert} loading={busy} onClick={() => answer("not_satisfactory")}>
          Not satisfactory
        </Button>
        <Button icon={CircleCheck} loading={busy} onClick={() => answer("done")}>
          Work done
        </Button>
      </div>
      {toast ? (
        <Toast tone={toast.tone} onDismiss={() => setToast(null)}>
          {toast.text}
        </Toast>
      ) : null}
    </Card>
  );
}
