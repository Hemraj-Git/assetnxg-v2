"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { FormProvider } from "react-hook-form";
import { FormRootError, FormText } from "@/components/form/fields";
import { useZodForm } from "@/components/form/use-zod-form";
import { Pencil, Plus, Tag, Trash2 } from "lucide-react";
import { TableMessage } from "@/components/data-table/table-message";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { NoticeToast } from "@/components/ui/notice-toast";
import { initialActionState, type ActionState } from "@/lib/form-actions";
import { roomTypeSchema, type RoomTypeValues } from "@/lib/schemas/location";
import { formatCount } from "@/lib/table-params";
import { deleteLocation, saveRoomType } from "../actions";
import type { RoomTypeRow } from "../data";

export function RoomTypesView({ types }: { types: RoomTypeRow[] }) {
  const [renaming, setRenaming] = useState<RoomTypeRow | null>(null);
  const [notice, setNotice] = useState<ActionState>(initialActionState);
  const [busy, startTransition] = useTransition();
  const addForm = useZodForm<RoomTypeValues>(roomTypeSchema, { name: "" });
  const [adding, startAdd] = useTransition();
  const add = addForm.handleSubmit((v) =>
    startAdd(async () => {
      const result = await saveRoomType(null, v);
      if (result.error) return addForm.setError("name", { message: result.error });
      addForm.reset({ name: "" });
      setNotice(result);
    }),
  );

  return (
    <>
      <NoticeToast notice={notice} />

      <FormProvider {...addForm}>
        <form onSubmit={add} noValidate className="flex max-w-xl flex-wrap items-end gap-2">
          <FormText label="New room type" name="name" maxLength={60} placeholder="e.g. Simulator room" className="min-w-56 flex-1" />
          <Button type="submit" loading={adding}>
            <Plus aria-hidden /> Add
          </Button>
        </form>
      </FormProvider>

      <div className="max-w-xl overflow-hidden rounded-md border border-border bg-surface">
        {types.length === 0 ? (
          <TableMessage icon={Tag}>No room types. Add the kinds of rooms your organisation has.</TableMessage>
        ) : (
          <ul>
            {types.map((t) => (
              <li key={t.id} className="flex items-center gap-3 border-b border-border px-4 py-2 last:border-b-0">
                <span className="flex-1 truncate text-cell font-medium">{t.name}</span>
                <span className="text-small text-text-3 tabular-nums">
                  {t.rooms === 0 ? "Not used" : `${formatCount(t.rooms)} ${t.rooms === 1 ? "room" : "rooms"}`}
                </span>
                <Button variant="ghost" size="icon-sm" aria-label={`Rename ${t.name}`} onClick={() => setRenaming(t)}>
                  <Pencil aria-hidden />
                </Button>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={t.rooms > 0 ? `${t.name} is in use and can't be removed` : `Remove ${t.name}`}
                  title={t.rooms > 0 ? "In use: give those rooms another type first" : undefined}
                  disabled={busy || t.rooms > 0}
                  onClick={() =>
                    startTransition(async () => {
                      setNotice(await deleteLocation("roomType", t.id));
                    })
                  }
                >
                  <Trash2 aria-hidden />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <p className="max-w-xl text-small text-text-3">
        A type that rooms use can&apos;t be removed; change those rooms on the{" "}
        <Link href="/admin/locations/rooms">Rooms</Link> tab first. Names ignore capitals: “Classroom” and
        “classroom” are the same type.
      </p>

      {renaming && (
        <RenameDialog
          key={renaming.id}
          type={renaming}
          onClose={() => setRenaming(null)}
          onDone={(message) => {
            setRenaming(null);
            setNotice({ error: null, success: message });
          }}
        />
      )}
    </>
  );
}

function RenameDialog({
  type,
  onClose,
  onDone,
}: {
  type: RoomTypeRow;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const form = useZodForm<RoomTypeValues>(roomTypeSchema, { name: type.name });
  const [pending, start] = useTransition();
  const submit = form.handleSubmit((v) =>
    start(async () => {
      const result = await saveRoomType(type.id, v);
      if (result.error) form.setError("root.server", { message: result.error });
      else onDone(`Renamed to ${v.name.trim()}.`);
    }),
  );

  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent size="sm">
        <FormProvider {...form}>
          <form onSubmit={submit} noValidate className="contents">
            <DialogHeader>
              <DialogTitle className="text-card-title">Rename {type.name}</DialogTitle>
              <DialogDescription>
                {type.rooms > 0 ? `The ${formatCount(type.rooms)} rooms of this type show the new name.` : "Not used by any room yet."}
              </DialogDescription>
            </DialogHeader>
            <div className="flex flex-col gap-4">
              <FormText label="Name" name="name" required maxLength={60} />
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
