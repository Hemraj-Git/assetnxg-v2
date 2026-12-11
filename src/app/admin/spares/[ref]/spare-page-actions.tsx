"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { FormProvider, useWatch } from "react-hook-form";
import { ArrowLeftRight, MonitorUp, Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { FormDate, FormRootError, FormSelect, FormText } from "@/components/form/fields";
import { useZodForm } from "@/components/form/use-zod-form";
import { NoticeToast } from "@/components/ui/notice-toast";
import { formatDate } from "@/lib/dates";
import { initialActionState, type ActionState } from "@/lib/form-actions";
import { deploySchema, stockSchema, type DeployValues, type StockValues } from "@/lib/schemas/spare";
import { cn } from "cn";
import { deleteSpare, deploySpare, recordStock } from "../actions";

type Place = { buildings: { id: string; name: string }[]; rooms: { id: string; code: string; name: string; buildingId: string }[] };

export function SparePageActions({
  spare,
  places,
  today,
  hasHistory,
  canDeploy = true,
}: {
  spare: { id: string; code: string; name: string; quantity: number; serialNo: string | null };
  places: Place;
  /** ISO date in the client's time zone. */
  today: string;
  hasHistory: boolean;
  /** "Deploy as asset" adds an asset: Admins only (owner, 10-12-2026). */
  canDeploy?: boolean;
}) {
  const [open, setOpen] = useState<"stock" | "deploy" | "delete" | null>(null);
  const [notice, setNotice] = useState<ActionState>(initialActionState);
  const [deleting, startDelete] = useTransition();

  return (
    <div className="flex flex-col items-end gap-2">
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => setOpen("stock")}>
          <ArrowLeftRight aria-hidden /> Adjust stock
        </Button>
        {canDeploy && (
          <Button
            variant="secondary"
            disabled={spare.quantity < 1}
            title={spare.quantity < 1 ? "None in stock to deploy" : undefined}
            onClick={() => setOpen("deploy")}
          >
            <MonitorUp aria-hidden /> Deploy as asset
          </Button>
        )}
        <Button variant="secondary" asChild>
          <Link href={`/admin/spares/${spare.code}/edit`}>
            <Pencil aria-hidden /> Edit
          </Link>
        </Button>
        {!hasHistory && (
          <Button variant="ghost" onClick={() => setOpen("delete")}>
            <Trash2 aria-hidden /> Delete
          </Button>
        )}
      </div>
      <NoticeToast notice={notice} />

      {open === "stock" && (
        <StockDialog
          spare={spare}
          onClose={() => setOpen(null)}
          onDone={(message) => {
            setOpen(null);
            setNotice({ error: null, success: message });
          }}
        />
      )}
      {open === "deploy" && <DeployDialog spare={spare} places={places} today={today} onClose={() => setOpen(null)} />}

      <ConfirmDialog
        open={open === "delete"}
        onOpenChange={(o) => !o && setOpen(null)}
        title={`Delete ${spare.code}?`}
        description="Only for a spare added by mistake. Its opening stock and links to documents go too. This can't be undone."
        confirmLabel="Delete spare"
        typeToConfirm={spare.code}
        pending={deleting}
        onConfirm={() =>
          startDelete(async () => {
            const result = await deleteSpare(spare.id);
            setOpen(null);
            setNotice(result);
          })
        }
      />
    </div>
  );
}

const STOCK_CHOICES = [
  { value: "received", title: "Received", hint: "Add to stock" },
  { value: "issued", title: "Taken out", hint: "Used or issued" },
  { value: "adjusted", title: "Count corrected", hint: "Set to what you counted" },
] as const;

function StockDialog({
  spare,
  onClose,
  onDone,
}: {
  spare: { id: string; code: string; name: string; quantity: number };
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const form = useZodForm<StockValues>(stockSchema, { action: "received", quantity: "", note: "" });
  const choice = useWatch({ control: form.control, name: "action" });
  const [pending, start] = useTransition();
  const submit = form.handleSubmit((v) =>
    start(async () => {
      const result = await recordStock(spare.id, v);
      if (result.error) form.setError("root.server", { message: result.error });
      else onDone(result.success ?? "Saved.");
    }),
  );

  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent size="md">
        <FormProvider {...form}>
          <form onSubmit={submit} noValidate className="contents">
            <DialogHeader>
              <DialogTitle className="text-card-title">Adjust stock · {spare.code}</DialogTitle>
              <DialogDescription>
                {spare.name} · {spare.quantity.toLocaleString("en-IN")} in stock now. Every change is kept in the stock history.
              </DialogDescription>
            </DialogHeader>
            <div className="flex flex-col gap-4">
              <fieldset className="grid gap-2 sm:grid-cols-3">
                <legend className="mb-1.5 text-[13px] leading-[18px] font-medium">What happened</legend>
                {STOCK_CHOICES.map((c) => (
                  <label
                    key={c.value}
                    className={cn("flex cursor-pointer flex-col rounded-sm border border-border px-3 py-2 hover:bg-sunken", choice === c.value && "border-primary bg-primary-weak")}
                  >
                    <input type="radio" value={c.value} className="sr-only" {...form.register("action")} />
                    <span className="text-[13.5px] font-medium">{c.title}</span>
                    <span className="text-xs text-text-3">{c.hint}</span>
                  </label>
                ))}
              </fieldset>
              <FormText
                label={choice === "adjusted" ? "Quantity counted" : choice === "received" ? "How many received" : "How many taken out"}
                name="quantity"
                inputMode="numeric"
                autoFocus
                className="sm:max-w-[220px]"
              />
              <FormText
                label="Note"
                name="note"
                optional
                maxLength={200}
                placeholder={choice === "received" ? "e.g. Invoice 4471" : choice === "issued" ? "e.g. AC repair, Block B" : "e.g. Monthly count"}
              />
              <FormRootError />
            </div>
            <DialogFooter>
              <Button type="button" variant="secondary" disabled={pending} onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" loading={pending}>
                Save
              </Button>
            </DialogFooter>
          </form>
        </FormProvider>
      </DialogContent>
    </Dialog>
  );
}

function DeployDialog({
  spare,
  places,
  today,
  onClose,
}: {
  spare: { id: string; code: string; name: string; quantity: number; serialNo: string | null };
  places: Place;
  today: string;
  onClose: () => void;
}) {
  const form = useZodForm<DeployValues>(deploySchema, {
    name: spare.name,
    buildingId: "",
    roomId: "",
    serialNo: spare.quantity === 1 ? (spare.serialNo ?? "") : "",
    installationDate: formatDate(today),
  });
  const buildingId = useWatch({ control: form.control, name: "buildingId" });
  const rooms = places.rooms.filter((r) => r.buildingId === buildingId);
  const [pending, start] = useTransition();
  const submit = form.handleSubmit((v) =>
    start(async () => {
      // Deployed: the action opens the new asset's page.
      const result = await deploySpare(spare.id, v);
      if (result?.error) form.setError("root.server", { message: result.error });
    }),
  );

  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent size="md">
        <FormProvider {...form}>
          <form onSubmit={submit} noValidate className="contents">
            <DialogHeader>
              <DialogTitle className="text-card-title">Deploy as asset · {spare.code}</DialogTitle>
              <DialogDescription>
                {`Makes a new asset with this spare's details, specifications and documents, and takes 1 from stock (${spare.quantity.toLocaleString("en-IN")} → ${(spare.quantity - 1).toLocaleString("en-IN")}). A warranty still running is added to the asset.`}
              </DialogDescription>
            </DialogHeader>
            <div className="flex flex-col gap-4">
              <FormText label="Asset name" name="name" maxLength={120} />
              <div className="grid gap-4 sm:grid-cols-2">
                <FormSelect
                  label="Building or block"
                  name="buildingId"
                  onChange={() => form.setValue("roomId", "")}
                  options={[{ value: "", label: "Choose…" }, ...places.buildings.map((b) => ({ value: b.id, label: b.name }))]}
                />
                <FormSelect
                  label="Room or area"
                  name="roomId"
                  disabled={!buildingId}
                  options={[{ value: "", label: buildingId ? "Choose…" : "Choose a building first" }, ...rooms.map((r) => ({ value: r.id, label: `${r.name} · ${r.code}` }))]}
                />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <FormText label="Serial number" name="serialNo" optional maxLength={80} help="Of this unit." />
                <FormDate label="Installation date" name="installationDate" help="Locked once saved." />
              </div>
              <FormRootError />
            </div>
            <DialogFooter>
              <Button type="button" variant="secondary" disabled={pending} onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" loading={pending}>
                Deploy
              </Button>
            </DialogFooter>
          </form>
        </FormProvider>
      </DialogContent>
    </Dialog>
  );
}
