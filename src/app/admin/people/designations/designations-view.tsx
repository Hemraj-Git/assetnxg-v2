"use client";

import { useState, useTransition } from "react";
import { FormProvider } from "react-hook-form";
import { FormRootError, FormText } from "@/components/form/fields";
import { useZodForm } from "@/components/form/use-zod-form";
import { designationSchema, type DesignationValues } from "@/lib/schemas/people";
import { BadgeCheck, MoreHorizontal, Pencil, Plus, Trash2 } from "lucide-react";
import { TableMessage } from "@/components/data-table/table-message";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { NoticeToast } from "@/components/ui/notice-toast";
import { formatCount } from "@/lib/table-params";
import { deleteDesignation, saveDesignation, type ActionState } from "../actions";
import type { DesignationRow } from "../people-table";

const initial: ActionState = { error: null, success: null };

/** null = closed; "new" = adding; otherwise the designation being renamed. */
type Editing = "new" | DesignationRow | null;

export function DesignationsView({ designations }: { designations: DesignationRow[] }) {
  const [editing, setEditing] = useState<Editing>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [notice, setNotice] = useState<ActionState>(initial);
  const [busy, startTransition] = useTransition();
  const deleting = designations.find((d) => d.id === deleteId) ?? null;

  return (
    <>
      <NoticeToast notice={notice} />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-2xl text-small text-text-2">
          Job titles to choose from when you add or edit a person, so everyone is spelled the same way. A designation
          gives no access; roles do.
        </p>
        <Button onClick={() => setEditing("new")}>
          <Plus aria-hidden /> Add designation
        </Button>
      </div>

      <div className="overflow-x-auto rounded-md border border-border bg-surface">
        {designations.length === 0 ? (
          <TableMessage
            icon={BadgeCheck}
            actions={
              <Button onClick={() => setEditing("new")}>
                <Plus aria-hidden /> Add designation
              </Button>
            }
          >
            No designations yet. Add them here, or while adding a person.
          </TableMessage>
        ) : (
          <table className="w-full min-w-[480px] border-separate border-spacing-0 text-cell">
            <thead>
              <tr>
                {["Designation", "People", ""].map((h, i) => (
                  <th
                    key={i}
                    scope="col"
                    className={`border-b border-border bg-surface px-4 py-2.5 text-[12.5px] font-medium text-text-2 ${
                      h === "People" ? "text-right" : "text-left"
                    } ${h === "" ? "w-12" : ""}`}
                  >
                    {h || <span className="sr-only">Actions</span>}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {designations.map((d) => (
                <tr key={d.id} className="hover:bg-sunken">
                  <th scope="row" className="border-b border-border px-4 py-2.5 text-left font-normal">
                    <button type="button" onClick={() => setEditing(d)} className="w-fit text-left font-medium hover:underline">
                      {d.name}
                    </button>
                  </th>
                  <td className="border-b border-border px-4 py-2.5 text-right tabular-nums">{formatCount(d.peopleCount)}</td>
                  <td className="border-b border-border px-2 py-1.5 text-right">
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${d.name}`}>
                          <MoreHorizontal aria-hidden />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onSelect={() => setEditing(d)}>
                          <Pencil aria-hidden /> Rename
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem variant="destructive" onSelect={() => setDeleteId(d.id)}>
                          <Trash2 aria-hidden /> Delete…
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {editing && (
        <DesignationDialog
          key={editing === "new" ? "new" : editing.id}
          designation={editing === "new" ? null : editing}
          onOpenChange={(o) => !o && setEditing(null)}
          onDone={(message) => {
            setEditing(null);
            setNotice({ error: null, success: message });
          }}
        />
      )}

      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(o) => !o && setDeleteId(null)}
        title={`Delete ${deleting?.name ?? "this designation"}?`}
        description={
          deleting && deleting.peopleCount > 0
            ? `${deleting.peopleCount === 1 ? "1 person has" : `${deleting.peopleCount} people have`} it. They are left with no designation; their roles and access don't change.`
            : "No one has it. It is taken off the list."
        }
        confirmLabel="Delete designation"
        pending={busy}
        onConfirm={() => {
          const id = deleteId;
          if (!id) return;
          startTransition(async () => {
            const result = await deleteDesignation(id);
            setNotice(result);
            setDeleteId(null);
          });
        }}
      />
    </>
  );
}

function DesignationDialog({
  designation,
  onOpenChange,
  onDone,
}: {
  designation: DesignationRow | null;
  onOpenChange: (open: boolean) => void;
  onDone: (message: string) => void;
}) {
  const form = useZodForm<DesignationValues>(designationSchema, { name: designation?.name ?? "" });
  const [pending, start] = useTransition();
  const submit = form.handleSubmit((v) =>
    start(async () => {
      const result = await saveDesignation(designation?.id ?? null, v);
      if (result.error) form.setError("root.server", { message: result.error });
      else onDone(result.success ?? "Saved.");
    }),
  );

  return (
    <Dialog open onOpenChange={(o) => !pending && onOpenChange(o)}>
      <DialogContent size="sm">
        <FormProvider {...form}>
          <form onSubmit={submit} noValidate className="contents">
            <DialogHeader>
              <DialogTitle className="text-card-title">{designation ? `Rename ${designation.name}` : "Add designation"}</DialogTitle>
              <DialogDescription>
                {designation && designation.peopleCount > 0
                  ? `${designation.peopleCount === 1 ? "1 person has" : `${designation.peopleCount} people have`} it; they show the new name.`
                  : "For example, Assistant Professor or Lab Technician."}
              </DialogDescription>
            </DialogHeader>
            <div className="flex flex-col gap-4">
              <FormText label="Designation" name="name" required maxLength={80} autoComplete="off" />
              <FormRootError />
            </div>
            <DialogFooter>
              <Button type="button" variant="secondary" disabled={pending} onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button type="submit" loading={pending}>
                {designation ? "Save" : "Add designation"}
              </Button>
            </DialogFooter>
          </form>
        </FormProvider>
      </DialogContent>
    </Dialog>
  );
}
