"use client";

import Link from "next/link";
import { useState, useTransition, type ReactNode } from "react";
import {
  ArrowDown,
  ArrowUp,
  Circle,
  CornerDownRight,
  Flame,
  MoreHorizontal,
  Pencil,
  Plus,
  Tag,
  Trash2,
  TriangleAlert,
  X,
  type LucideIcon,
} from "lucide-react";
import { CategoryDialog, SubCategoryDialog } from "@/components/categories/taxonomy-dialogs";
import { TableMessage } from "@/components/data-table/table-message";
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { CheckboxRow, FormMessage, SelectField, TextField, inputClass } from "@/components/ui/field";
import { NoticeToast } from "@/components/ui/notice-toast";
import { StatusChip, type ChipTone } from "@/components/ui/status-chip";
import {
  FIELD_TYPE_LABEL,
  MAX_ASSET_FIELDS,
  PRIORITY_LABEL,
  SLA_PRIORITIES,
  newFieldKey,
  type AssetField,
  type AssetFieldType,
  type CategoryNode,
  type SlaPriority,
  type SubCategoryNode,
  type TaxonomyRow,
} from "@/lib/categories";
import { initialActionState, type ActionState } from "@/lib/form-actions";
import { REPEAT_LABEL } from "@/lib/templates";
import { deleteTaxonomy, saveCategory, saveSubCategory } from "./actions";
import type { TemplateOption } from "./data";

const PRIORITY_STYLE: Record<SlaPriority, { tone: ChipTone; icon: LucideIcon }> = {
  critical: { tone: "danger", icon: Flame },
  high: { tone: "warning", icon: TriangleAlert },
  medium: { tone: "info", icon: Circle },
  low: { tone: "neutral", icon: ArrowDown },
};

export function PriorityChip({ priority }: { priority: SlaPriority }) {
  const s = PRIORITY_STYLE[priority];
  return (
    <StatusChip tone={s.tone} icon={s.icon}>
      {PRIORITY_LABEL[priority]}
    </StatusChip>
  );
}

type Editing =
  | { kind: "category"; category: CategoryNode | null }
  | { kind: "sub"; sub: SubCategoryNode | null; category: CategoryNode }
  | null;

type Deleting = { kind: "category" | "sub"; id: string; code: string; name: string; blocked: boolean } | null;

export function CategoriesView({
  rows,
  categories,
  templates,
}: {
  rows: TaxonomyRow[];
  categories: CategoryNode[];
  templates: TemplateOption[];
}) {
  const [editing, setEditing] = useState<Editing>(null);
  const [deleting, setDeleting] = useState<Deleting>(null);
  const [notice, setNotice] = useState<ActionState>(initialActionState);
  const [busy, startTransition] = useTransition();

  const done = (message: string) => {
    setEditing(null);
    setNotice({ error: null, success: message });
  };

  return (
    <>
      <NoticeToast notice={notice} />

      <div className="flex justify-end">
        <Button onClick={() => setEditing({ kind: "category", category: null })}>
          <Plus aria-hidden /> Add category
        </Button>
      </div>

      <div className="overflow-x-auto rounded-md border border-border bg-surface">
        {rows.length === 0 ? (
          <TableMessage
            icon={Tag}
            actions={
              <Button onClick={() => setEditing({ kind: "category", category: null })}>
                <Plus aria-hidden /> Add category
              </Button>
            }
          >
            No categories yet. Start with broad groups (Electrical, HVAC, Plumbing), then add sub-categories for each kind of asset.
          </TableMessage>
        ) : (
          <table className="w-full min-w-[680px] border-separate border-spacing-0 text-cell">
            <thead>
              <tr>
                {["Category / sub-category", "Default priority", "Asset fields", ""].map((h, i) => (
                  <th
                    key={i}
                    scope="col"
                    className={`border-b border-border px-4 py-2.5 text-left text-[12.5px] font-medium text-text-2 ${h === "" ? "w-12" : ""}`}
                  >
                    {h || <span className="sr-only">Actions</span>}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) =>
                row.kind === "category" ? (
                  <tr key={row.category.id} className="bg-sunken/50 hover:bg-sunken">
                    <th scope="row" className="border-b border-border px-4 py-2.5 text-left font-normal">
                      <span className="flex min-w-0 flex-col">
                        <button
                          type="button"
                          onClick={() => setEditing({ kind: "category", category: row.category })}
                          className="w-fit text-left font-semibold hover:underline"
                        >
                          {row.category.name}
                        </button>
                        <span className="text-small text-text-3">
                          <span className="id">{row.category.code}</span>
                          {" · "}
                          {row.subCount} {row.subCount === 1 ? "sub-category" : "sub-categories"}
                          {row.category.description ? ` · ${row.category.description}` : ""}
                        </span>
                      </span>
                    </th>
                    <td className="border-b border-border px-4 py-2.5" />
                    <td className="border-b border-border px-4 py-2.5" />
                    <td className="border-b border-border px-2 py-1.5 text-right">
                      <RowMenu label={row.category.name}>
                        <DropdownMenuItem onSelect={() => setEditing({ kind: "category", category: row.category })}>
                          <Pencil aria-hidden /> Edit
                        </DropdownMenuItem>
                        <DropdownMenuItem onSelect={() => setEditing({ kind: "sub", sub: null, category: row.category })}>
                          <Plus aria-hidden /> Add a sub-category
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          variant="destructive"
                          onSelect={() =>
                            setDeleting({
                              kind: "category",
                              id: row.category.id,
                              code: row.category.code,
                              name: row.category.name,
                              blocked: row.subCount > 0,
                            })
                          }
                        >
                          <Trash2 aria-hidden /> Delete…
                        </DropdownMenuItem>
                      </RowMenu>
                    </td>
                  </tr>
                ) : (
                  <tr key={row.sub.id} className="hover:bg-sunken">
                    <th scope="row" className="border-b border-border px-4 py-2.5 text-left font-normal">
                      <span className="flex items-start gap-2 pl-4">
                        <CornerDownRight aria-hidden className="mt-0.5 size-4 flex-none text-text-3" />
                        <span className="flex min-w-0 flex-col">
                          <button
                            type="button"
                            onClick={() => setEditing({ kind: "sub", sub: row.sub, category: row.category })}
                            className="w-fit text-left font-medium hover:underline"
                          >
                            {row.sub.name}
                          </button>
                          <span className="text-small text-text-3">
                            <span className="id">{row.sub.code}</span>
                            {row.sub.templateIds.length > 0
                              ? ` · ${row.sub.templateIds.length} ${row.sub.templateIds.length === 1 ? "template" : "templates"}`
                              : ""}
                            {row.sub.description ? ` · ${row.sub.description}` : ""}
                          </span>
                        </span>
                      </span>
                    </th>
                    <td className="border-b border-border px-4 py-2.5">
                      {row.sub.slaPriority ? (
                        <PriorityChip priority={row.sub.slaPriority} />
                      ) : (
                        <span className="text-text-3">Requester chooses</span>
                      )}
                    </td>
                    <td className="border-b border-border px-4 py-2.5 text-text-2">
                      {row.sub.assetFields.length === 0 ? (
                        <span className="text-text-3">None</span>
                      ) : (
                        <span className="line-clamp-2 max-w-[320px]">{row.sub.assetFields.map((f) => f.label).join(", ")}</span>
                      )}
                    </td>
                    <td className="border-b border-border px-2 py-1.5 text-right">
                      <RowMenu label={row.sub.name}>
                        <DropdownMenuItem onSelect={() => setEditing({ kind: "sub", sub: row.sub, category: row.category })}>
                          <Pencil aria-hidden /> Edit
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          variant="destructive"
                          onSelect={() =>
                            setDeleting({ kind: "sub", id: row.sub.id, code: row.sub.code, name: row.sub.name, blocked: false })
                          }
                        >
                          <Trash2 aria-hidden /> Delete…
                        </DropdownMenuItem>
                      </RowMenu>
                    </td>
                  </tr>
                ),
              )}
            </tbody>
          </table>
        )}
      </div>

      {editing?.kind === "category" && (
        <CategoryDialog
          key={editing.category?.id ?? "new"}
          category={editing.category}
          save={(prev, formData) => saveCategory(editing.category?.id ?? null, prev, formData)}
          onClose={() => setEditing(null)}
          onDone={(r) => done(r.success ?? "")}
        />
      )}
      {editing?.kind === "sub" && (
        <SubCategoryDialog
          key={editing.sub?.id ?? `new-${editing.category.id}`}
          mode="admin"
          sub={editing.sub}
          category={editing.category}
          templates={templates}
          save={(prev, formData) => saveSubCategory(editing.sub?.id ?? null, editing.category.id, prev, formData)}
          onClose={() => setEditing(null)}
          onDone={(r) => done(r.success ?? "")}
        />
      )}

      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={`Delete ${deleting?.name ?? ""}?`}
        description={
          deleting?.blocked
            ? "It still has sub-categories. Delete them first, or the delete is refused."
            : deleting?.kind === "sub"
              ? "This can't be undone. Once assets use a sub-category, it can't be deleted."
              : "This can't be undone."
        }
        confirmLabel={deleting?.kind === "category" ? "Delete category" : "Delete sub-category"}
        typeToConfirm={deleting?.code}
        pending={busy}
        onConfirm={() => {
          const target = deleting;
          if (!target) return;
          startTransition(async () => {
            setNotice(await deleteTaxonomy(target.kind, target.id));
            setDeleting(null);
          });
        }}
      />

      {categories.length > 0 && (
        <p className="max-w-3xl text-small text-text-3">
          Codes come from the name (Electrical → ELEC, Lighting → ELEC-LIGH) and never change, even after a rename.
          Preventive and inspection templates are linked to sub-categories once checklist templates are set up.
        </p>
      )}
    </>
  );
}

function RowMenu({ label, children }: { label: string; children: ReactNode }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${label}`}>
          <MoreHorizontal aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">{children}</DropdownMenuContent>
    </DropdownMenu>
  );
}
