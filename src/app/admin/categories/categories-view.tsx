"use client";

import { useState, useTransition, type ReactNode } from "react";
import { ArrowDown, Circle, Flame, MoreHorizontal, Pencil, Plus, Search, Tag, Trash2, TriangleAlert, type LucideIcon } from "lucide-react";
import { CategoryDialog, SubCategoryDialog } from "@/components/categories/taxonomy-dialogs";
import { TableMessage } from "@/components/data-table/table-message";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { inputClass } from "@/components/ui/field";
import { NoticeToast } from "@/components/ui/notice-toast";
import { StatusChip, type ChipTone } from "@/components/ui/status-chip";
import { PRIORITY_LABEL, type CategoryNode, type SlaPriority, type SubCategoryNode } from "@/lib/categories";
import { initialActionState, type ActionState } from "@/lib/form-actions";
import type { ChecklistKind } from "@/lib/templates";
import { cn } from "cn";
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

const byName = <T extends { name: string }>(a: T, b: T) => a.name.localeCompare(b.name, "en", { sensitivity: "base", numeric: true });

/**
 * Categories in two panes (owner, 10-12-2026: the one table with indented
 * rows was confusing, and adding a sub-category was hidden in a menu): the
 * categories on the left, the chosen one's sub-categories on the right with
 * "Add sub-category" in plain sight.
 */
export function CategoriesView({
  categories,
  subs,
  templates,
  kinds,
}: {
  categories: CategoryNode[];
  subs: SubCategoryNode[];
  templates: TemplateOption[];
  /** The checklist kinds this client has switched on. */
  kinds: ChecklistKind[];
}) {
  const sorted = [...categories].sort(byName);
  const [chosenId, setChosenId] = useState<string | null>(sorted[0]?.id ?? null);
  const [find, setFind] = useState("");
  const [editing, setEditing] = useState<Editing>(null);
  const [deleting, setDeleting] = useState<Deleting>(null);
  const [notice, setNotice] = useState<ActionState>(initialActionState);
  const [busy, startTransition] = useTransition();

  const chosen = sorted.find((c) => c.id === chosenId) ?? sorted[0] ?? null;
  const subsOf = (id: string) => subs.filter((s) => s.categoryId === id).sort(byName);
  const q = find.trim().toLowerCase();
  // Searching matches a category or any of its sub-categories.
  const shown = q
    ? sorted.filter((c) => `${c.name} ${c.code}`.toLowerCase().includes(q) || subsOf(c.id).some((s) => `${s.name} ${s.code}`.toLowerCase().includes(q)))
    : sorted;
  const chosenSubs = chosen ? subsOf(chosen.id) : [];
  const templateById = new Map(templates.map((t) => [t.id, t]));
  const pickerKinds = kinds.filter((k): k is "pm" | "inspection" => k === "pm" || k === "inspection");

  const done = (message: string) => {
    setEditing(null);
    setNotice({ error: null, success: message });
  };

  if (sorted.length === 0) {
    return (
      <>
        <NoticeToast notice={notice} />
        <div className="rounded-md border border-border bg-surface">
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
        </div>
        {editing?.kind === "category" && (
          <CategoryDialog
            category={null}
            save={(prev, formData) => saveCategory(null, prev, formData)}
            onClose={() => setEditing(null)}
            onDone={(r) => {
              if (r.id) setChosenId(r.id);
              done(r.success ?? "");
            }}
          />
        )}
      </>
    );
  }

  return (
    <>
      <NoticeToast notice={notice} />

      <div className="grid items-start gap-4 lg:grid-cols-[300px_minmax(0,1fr)]">
        {/* Categories */}
        <section aria-label="Categories" className="flex flex-col rounded-md border border-border bg-surface lg:sticky lg:top-4">
          <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
            <h2 className="text-card-title">Categories</h2>
            <Button size="sm" onClick={() => setEditing({ kind: "category", category: null })}>
              <Plus aria-hidden /> Add
            </Button>
          </div>
          <div className="border-b border-border p-2">
            <label className="relative block">
              <span className="sr-only">Find a category or sub-category</span>
              <Search aria-hidden className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-text-3" />
              <input value={find} onChange={(e) => setFind(e.target.value)} placeholder="Find a category or sub-category" className={cn(inputClass, "h-8 pl-8 text-[13px]")} />
            </label>
          </div>
          <ul className="flex max-h-[60vh] flex-col overflow-y-auto p-1.5 max-lg:max-h-72">
            {shown.map((c) => {
              const n = subsOf(c.id).length;
              const current = chosen?.id === c.id;
              return (
                <li key={c.id}>
                  <button
                    type="button"
                    aria-current={current ? "true" : undefined}
                    onClick={() => setChosenId(c.id)}
                    className={cn(
                      "flex w-full items-center gap-2 rounded-sm px-3 py-2 text-left",
                      current ? "bg-primary-weak text-primary-ink" : "hover:bg-sunken",
                    )}
                  >
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className={cn("truncate text-[13.5px]", current ? "font-semibold" : "font-medium")}>{c.name}</span>
                      <span className="id text-xs text-text-3">{c.code}</span>
                    </span>
                    <span className="flex-none rounded-full bg-sunken px-2 py-0.5 text-xs text-text-2 tabular-nums">{n}</span>
                  </button>
                </li>
              );
            })}
            {shown.length === 0 && <li className="px-3 py-4 text-center text-small text-text-3">Nothing matches.</li>}
          </ul>
        </section>

        {/* The chosen category's sub-categories */}
        {chosen && (
          <section aria-label={`${chosen.name} sub-categories`} className="flex min-w-0 flex-col rounded-md border border-border bg-surface">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border px-5 py-4">
              <div className="flex min-w-0 flex-col gap-0.5">
                <h2 className="text-card-title">
                  {chosen.name} <span className="id text-[13px] font-normal text-text-3">· {chosen.code}</span>
                </h2>
                <p className="text-small text-text-3">
                  {chosenSubs.length} {chosenSubs.length === 1 ? "sub-category" : "sub-categories"}
                  {chosen.description ? ` · ${chosen.description}` : ""}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button onClick={() => setEditing({ kind: "sub", sub: null, category: chosen })}>
                  <Plus aria-hidden /> Add sub-category
                </Button>
                <RowMenu label={chosen.name}>
                  <DropdownMenuItem onSelect={() => setEditing({ kind: "category", category: chosen })}>
                    <Pencil aria-hidden /> Edit category
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    variant="destructive"
                    onSelect={() => setDeleting({ kind: "category", id: chosen.id, code: chosen.code, name: chosen.name, blocked: chosenSubs.length > 0 })}
                  >
                    <Trash2 aria-hidden /> Delete category…
                  </DropdownMenuItem>
                </RowMenu>
              </div>
            </div>

            {chosenSubs.length === 0 ? (
              <TableMessage
                icon={Tag}
                actions={
                  <Button onClick={() => setEditing({ kind: "sub", sub: null, category: chosen })}>
                    <Plus aria-hidden /> Add sub-category
                  </Button>
                }
              >
                {chosen.name} has no sub-categories yet. Add one for each kind of asset, e.g. Lighting or DG set.
              </TableMessage>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] border-separate border-spacing-0 text-cell">
                  <thead>
                    <tr>
                      {["Sub-category", "Default priority", "Asset fields", "Templates", ""].map((h, i) => (
                        <th key={i} scope="col" className={cn("border-b border-border px-4 py-2.5 text-left text-[12.5px] font-medium text-text-2", h === "" && "w-12")}>
                          {h || <span className="sr-only">Actions</span>}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {chosenSubs.map((s) => {
                      const linked = s.templateIds.map((id) => templateById.get(id)).filter((t): t is TemplateOption => Boolean(t));
                      const pm = linked.filter((t) => t.kind === "pm");
                      const insp = linked.filter((t) => t.kind === "inspection");
                      return (
                        <tr key={s.id} className="hover:bg-sunken">
                          <th scope="row" className="border-b border-border px-4 py-2.5 text-left font-normal">
                            <button type="button" onClick={() => setEditing({ kind: "sub", sub: s, category: chosen })} className="flex min-w-0 flex-col text-left">
                              <span className="font-medium hover:underline">{s.name}</span>
                              <span className="text-small text-text-3">
                                <span className="id">{s.code}</span>
                                {s.description ? ` · ${s.description}` : ""}
                              </span>
                            </button>
                          </th>
                          <td className="border-b border-border px-4 py-2.5">
                            {s.slaPriority ? <PriorityChip priority={s.slaPriority} /> : <span className="text-text-3">Requester chooses</span>}
                          </td>
                          <td className="border-b border-border px-4 py-2.5 text-text-2">
                            {s.assetFields.length === 0 ? (
                              <span className="text-text-3">None</span>
                            ) : (
                              <span className="line-clamp-2 max-w-[260px]" title={s.assetFields.map((f) => f.label).join(", ")}>
                                {s.assetFields.map((f) => f.label).join(", ")}
                              </span>
                            )}
                          </td>
                          <td className="border-b border-border px-4 py-2.5 text-text-2">
                            {linked.length === 0 ? (
                              <span className="text-text-3">None</span>
                            ) : (
                              <span className="flex flex-col gap-0.5" title={linked.map((t) => t.title).join(", ")}>
                                {pm.length > 0 && <span>{pm.length} PM</span>}
                                {insp.length > 0 && <span>{insp.length} inspection</span>}
                              </span>
                            )}
                          </td>
                          <td className="border-b border-border px-2 py-1.5 text-right">
                            <RowMenu label={s.name}>
                              <DropdownMenuItem onSelect={() => setEditing({ kind: "sub", sub: s, category: chosen })}>
                                <Pencil aria-hidden /> Edit
                              </DropdownMenuItem>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem variant="destructive" onSelect={() => setDeleting({ kind: "sub", id: s.id, code: s.code, name: s.name, blocked: false })}>
                                <Trash2 aria-hidden /> Delete…
                              </DropdownMenuItem>
                            </RowMenu>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}
      </div>

      <p className="max-w-3xl text-small text-text-3">
        Codes come from the name (Electrical → ELEC, Lighting → ELEC-LIGH) and never change, even after a rename. A sub-category&apos;s templates are
        offered to its assets when they are added.
      </p>

      {editing?.kind === "category" && (
        <CategoryDialog
          key={editing.category?.id ?? "new"}
          category={editing.category}
          save={(prev, formData) => saveCategory(editing.category?.id ?? null, prev, formData)}
          onClose={() => setEditing(null)}
          onDone={(r) => {
            if (!editing.category && r.id) setChosenId(r.id);
            done(r.success ?? "");
          }}
        />
      )}
      {editing?.kind === "sub" && (
        <SubCategoryDialog
          key={editing.sub?.id ?? `new-${editing.category.id}`}
          mode="admin"
          sub={editing.sub}
          category={editing.category}
          templates={templates}
          kinds={pickerKinds}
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
