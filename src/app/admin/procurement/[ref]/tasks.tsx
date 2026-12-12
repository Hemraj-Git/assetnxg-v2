"use client";

import { useMoney } from "@/components/org-format";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition, type ReactNode } from "react";
import { ArrowLeft, Check, Download, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DialogAsPage } from "@/components/ui/dialog";
import { NoticeToast } from "@/components/ui/notice-toast";
import { formatDate } from "@/lib/dates";
import { submitPurchaseOrder, updatePurchaseOrder } from "@/lib/po-actions";
import type { DoneKey } from "@/lib/purchase-done";
import type { PurchaseFileData } from "@/lib/purchase-file-server";
import type { Quotation } from "@/lib/requisitions-server";
import { PaymentSection } from "../purchase-orders/payment-section";
import { PoTerms } from "../purchase-orders/po-terms";
import { ChangeDialog } from "../purchase-orders/po-view";
import { InventoryDialog, ReceiptDialog, mergeChoices } from "../purchase-orders/receipts-section";
import { QuotationWizard } from "../requisitions/quotation-wizard";
import { QuotationsSection } from "../requisitions/quotations-section";
import { RequisitionDialog } from "../requisitions/requisition-dialog";

type Notice = { error: string | null; success: string | null };

const fileOf = (code: string, done?: DoneKey) => `/admin/procurement/${encodeURIComponent(code)}${done ? `?done=${done}` : ""}`;

/** The frame of a job's own page: back to the purchase, then the job. */
function TaskPage({ back, children, wide = false }: { back: { href: string; label: string }; children: ReactNode; wide?: boolean }) {
  return (
    <div className={wide ? "flex flex-col gap-4" : "flex max-w-[1000px] flex-col gap-4"}>
      <Link href={back.href} className="inline-flex w-fit items-center gap-1.5 text-small">
        <ArrowLeft aria-hidden className="size-4" /> {back.label}
      </Link>
      {children}
    </div>
  );
}

function useDone(code: string) {
  const router = useRouter();
  return {
    back: () => router.push(fileOf(code)),
    done: (key: DoneKey) => router.push(fileOf(code, key)),
  };
}

// ── New request, and changing one ────────────────────────────────────────

export function NewRequestTask({ currency }: { currency: string }) {
  const router = useRouter();
  return (
    <TaskPage back={{ href: "/admin/procurement/requisitions", label: "Back to Purchases" }}>
      <DialogAsPage>
        <RequisitionDialog
          editing={null}
          currency={currency}
          onClose={() => router.push("/admin/procurement/requisitions")}
          onDone={(_message, id) => router.push(id ? `/admin/procurement/${id}?done=request` : "/admin/procurement/requisitions")}
        />
      </DialogAsPage>
    </TaskPage>
  );
}

export function EditRequestTask({ data }: { data: PurchaseFileData }) {
  const nav = useDone(data.req.code);
  return (
    <TaskPage back={{ href: fileOf(data.req.code), label: `Back to ${data.req.code}` }}>
      <DialogAsPage>
        <RequisitionDialog editing={data.req} currency={data.currency} onClose={nav.back} onDone={() => nav.done("request")} />
      </DialogAsPage>
    </TaskPage>
  );
}

// ── Quotations ───────────────────────────────────────────────────────────

export function QuotationTask({ data, quote }: { data: PurchaseFileData; quote: Quotation | null }) {
  const nav = useDone(data.req.code);
  const [added, setAdded] = useState<{ id: string; name: string }[]>([]);
  const [notice, setNotice] = useState<Notice>({ error: null, success: null });
  const vendors = [...data.vendors, ...added.filter((a) => !data.vendors.some((v) => v.id === a.id))].sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }));
  return (
    <TaskPage back={{ href: fileOf(data.req.code), label: `Back to ${data.req.code}` }}>
      <NoticeToast notice={notice} />
      <p className="text-small text-text-2">
        {data.req.title} · {data.req.items.length} item{data.req.items.length === 1 ? "" : "s"}
      </p>
      <DialogAsPage>
        <QuotationWizard
          req={data.req}
          quote={quote}
          vendors={vendors}
          onVendorAdded={(v) => setAdded((a) => [...a, v])}
          currency={data.currency}
          onClose={nav.back}
          onDone={(n) => (n.error ? setNotice(n) : nav.done("quotation"))}
        />
      </DialogAsPage>
    </TaskPage>
  );
}

export function CompareTask({ data }: { data: PurchaseFileData }) {
  const [notice, setNotice] = useState<Notice>({ error: null, success: null });
  const code = data.req.code;
  return (
    <TaskPage wide back={{ href: fileOf(code), label: `Back to ${code}` }}>
      <NoticeToast notice={notice} />
      <div className="flex flex-col gap-1">
        <h1 className="text-page">Compare and select a quotation</h1>
        <p className="text-small text-text-2">
          {data.req.title} · {data.req.departmentName} · raised by {data.req.requesterName}
        </p>
      </div>
      <section className="rounded-md border border-border bg-surface p-4">
        <QuotationsSection
          req={data.req}
          vendors={data.vendors}
          canHandle={data.roles.canAct}
          isPm={data.roles.isPm}
          canSelect={data.req.myStage === "selection"}
          currency={data.currency}
          links={{ add: `${fileOf(code)}/quotation`, change: (id) => `${fileOf(code)}/quotation?q=${id}` }}
          onNotice={setNotice}
        />
      </section>
      <p className="text-small text-text-3">The lowest total that meets the specification is marked, not chosen for you. Ratings are the average the procurement team gave after earlier orders.</p>
    </TaskPage>
  );
}

// ── Goods received and the inventory ─────────────────────────────────────

export function ReceiveTask({ data, receiptId }: { data: PurchaseFileData; receiptId: string | null }) {
  const nav = useDone(data.req.code);
  const po = data.po!;
  const receipt = receiptId ? (po.receipts.find((r) => r.id === receiptId) ?? null) : null;
  return (
    <TaskPage back={{ href: fileOf(data.req.code), label: `Back to ${data.req.code}` }}>
      <p className="text-small text-text-2">
        {po.code} · {po.vendorName} · {data.req.title}
      </p>
      <DialogAsPage>
        <ReceiptDialog
          po={po}
          documents={data.documents.filter((d) => d.status === "pending")}
          receipt={receipt}
          today={data.today}
          onClose={nav.back}
          onDone={() => nav.done("received")}
        />
      </DialogAsPage>
    </TaskPage>
  );
}

export function InventoryTask({ data, receiptId }: { data: PurchaseFileData; receiptId: string }) {
  const nav = useDone(data.req.code);
  const po = data.po!;
  const receipt = po.receipts.find((r) => r.id === receiptId)!;
  const [added, setAdded] = useState<{ categories: PurchaseFileData["inventory"]["categories"]; subCategories: PurchaseFileData["inventory"]["subCategories"] }>({ categories: [], subCategories: [] });
  return (
    <TaskPage back={{ href: fileOf(data.req.code), label: `Back to ${data.req.code}` }}>
      <div className="flex flex-col gap-1">
        <h1 className="text-page">Add to the inventory</h1>
        <p className="text-small text-text-2">
          {receipt.code} · {po.code} · {po.vendorName} · only accepted goods go in
        </p>
      </div>
      <DialogAsPage heading="h2">
        <InventoryDialog
          po={po}
          receipt={receipt}
          lists={mergeChoices(data.inventory, added)}
          onAdd={(more) => setAdded((a) => ({ categories: [...a.categories, ...(more.categories ?? [])], subCategories: [...a.subCategories, ...(more.subCategories ?? [])] }))}
          onClose={nav.back}
          onDone={() => nav.done("stocked")}
        />
      </DialogAsPage>
    </TaskPage>
  );
}

// ── Write the purchase order ─────────────────────────────────────────────

export function WritePoTask({ data }: { data: PurchaseFileData }) {
  const { amount } = useMoney();
  const nav = useDone(data.req.code);
  const po = data.po!;
  const [notice, setNotice] = useState<Notice>({ error: null, success: null });
  const [busy, start] = useTransition();
  const money = (n: number) => `${data.currency} ${amount(n)}`;
  const scheduled = data.schedule.reduce((n, p) => n + p.percent, 0);
  const checks: [boolean, string][] = [
    [true, "Items and prices come from the quotation"],
    [Boolean(po.deliveryAddress), po.deliveryAddress ? "Delivery address set" : "Delivery address not set yet"],
    [Boolean(po.deliverBy), po.deliverBy ? `Deliver by ${formatDate(po.deliverBy)}` : "Deliver-by date not set yet"],
    [data.schedule.length > 0 && Math.abs(scheduled - 100) < 0.001, data.schedule.length ? `Payment: ${data.schedule.length} part${data.schedule.length === 1 ? "" : "s"}, ${scheduled}%` : "Payment schedule not set yet"],
  ];
  const editable = po.status === "draft";
  return (
    <TaskPage wide back={{ href: fileOf(data.req.code), label: `Back to ${data.req.code}` }}>
      <NoticeToast notice={notice} />
      <div className="flex flex-col gap-1">
        <h1 className="text-page">{editable ? "Write the purchase order" : `Purchase order ${po.code}`}</h1>
        <p className="text-small text-text-2">
          {po.code} · {po.vendorName} · {data.req.title} · the number is kept once it goes to Accounts
        </p>
      </div>
      <div className="flex flex-wrap items-start gap-4">
        <div className="flex min-w-0 flex-[999_1_560px] flex-col gap-4">
          <section className="flex flex-col gap-2 rounded-md border border-border bg-surface p-5">
            <h2 className="text-section">Items</h2>
            <p className="text-small text-text-3">From the selected quotation {po.quotationCode}; they don&apos;t change here.</p>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[520px] text-cell">
                <thead className="text-left text-xs text-text-3">
                  <tr>
                    <th className="pb-1 font-normal">Item</th>
                    <th className="pb-1 text-right font-normal">Qty</th>
                    <th className="pb-1 text-right font-normal">Each</th>
                    <th className="pb-1 text-right font-normal">Amount ({data.currency})</th>
                  </tr>
                </thead>
                <tbody>
                  {po.lines.map((l) => (
                    <tr key={l.id} className="border-t border-border">
                      <td className="py-1.5 pr-2">{l.description}</td>
                      <td className="py-1.5 text-right tabular-nums">
                        {l.quantity} {l.unit}
                      </td>
                      <td className="py-1.5 text-right tabular-nums">{amount(l.unitPrice)}</td>
                      <td className="py-1.5 text-right tabular-nums">{amount(l.lineTotal)}</td>
                    </tr>
                  ))}
                  <tr className="border-t border-border font-semibold">
                    <td colSpan={3} className="py-1.5 text-right">
                      Total with tax
                    </td>
                    <td className="py-1.5 text-right tabular-nums">{amount(po.total)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>
          <DialogAsPage heading="h2">
            {editable && (
              <ChangeDialog
                po={po}
                pending={busy}
                onClose={nav.back}
                onSave={(v) =>
                  start(async () => {
                    setNotice(await updatePurchaseOrder({ id: po.id, ...v }));
                  })
                }
              />
            )}
            <section className="flex flex-col gap-3 rounded-md border border-border bg-surface p-5">
              <h2 className="text-section">Delivery and payment terms</h2>
              <PoTerms po={po} schedule={data.schedule} canChange={data.roles.isPm && editable} choices={data.termChoices} onNotice={setNotice} />
            </section>
            <section className="flex flex-col gap-3 rounded-md border border-border bg-surface p-5">
              <h2 className="text-section">How it is paid</h2>
              <PaymentSection po={po} schedule={data.schedule} payments={data.payments} plans={data.plans} isPm={data.roles.isPm} currency={data.currency} today={data.todayIso} listPayments={false} onNotice={setNotice} />
            </section>
          </DialogAsPage>
        </div>
        <aside className="sticky top-4 flex flex-[1_1_300px] flex-col gap-3 rounded-md border border-border bg-surface p-4">
          <h2 className="text-[14px] font-semibold">{editable ? "Before it goes to Accounts" : "Where it is"}</h2>
          {checks.map(([ok, text]) => (
            <p key={text} className={ok ? "flex items-center gap-2 text-[13px]" : "flex items-center gap-2 text-[13px] text-warning-ink"}>
              <Check aria-hidden className={ok ? "size-3.5 text-success" : "size-3.5 opacity-0"} /> {text}
            </p>
          ))}
          <p className="flex justify-between border-t border-border pt-2.5 font-semibold">
            <span>PO total</span>
            <span className="tabular-nums">{money(po.total)}</span>
          </p>
          {editable && (
            <Button
              disabled={busy}
              onClick={() =>
                start(async () => {
                  const r = await submitPurchaseOrder(po.id);
                  if (r.error) setNotice(r);
                  else nav.done("po_sent");
                })
              }
            >
              <Send aria-hidden /> Send to Accounts for approval
            </Button>
          )}
          <Button variant="secondary" asChild>
            <a href={`/print/purchase-orders/${po.id}/pdf`}>
              <Download aria-hidden /> Preview the PDF
            </a>
          </Button>
          <p className="text-xs text-text-3">Accounts approves the PO with its payment schedule; after that the schedule can&apos;t change. Until then the PDF says “Draft, not approved”.</p>
        </aside>
      </div>
    </TaskPage>
  );
}
