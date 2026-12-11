"use client";

import { useState, useTransition } from "react";
import { FormProvider, useWatch } from "react-hook-form";
import { FormCheckList, FormDate, FormRootError, FormSelect, FormText, useFieldError } from "@/components/form/fields";
import { useZodForm } from "@/components/form/use-zod-form";
import {
  editPersonSchema,
  headSchema,
  inviteSchema,
  standInSchema,
  type EditPersonValues,
  type HeadValues,
  type InviteValues,
  type StandInValues,
} from "@/lib/schemas/people";
import type { ColumnDef } from "@tanstack/react-table";
import { CalendarClock, CircleCheck, Clock, Crown, Eye, Mail, Pencil, TriangleAlert, UserMinus, UserPlus, Users, X } from "lucide-react";
import { DataTable } from "@/components/data-table/data-table";
import { TableMessage } from "@/components/data-table/table-message";
import { Avatar } from "@/components/shell/avatar";
import { AccountDetailsDialog } from "@/components/ui/account-details-dialog";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  DetailDrawer,
  DrawerBody,
  DrawerFacts,
  DrawerFooter,
  DrawerHeader,
  DrawerSection,
} from "@/components/ui/detail-drawer";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { NoticeToast } from "@/components/ui/notice-toast";
import { StatusChip } from "@/components/ui/status-chip";
import { formatDate } from "@/lib/dates";
import { ROLE_LABELS, roleSummary, type RoleGroup } from "@/lib/roles";
import type { TableParams } from "@/lib/table-params";
import {
  addStandIn,
  invitePerson,
  removePerson,
  removeStandIn,
  resendInvite,
  setDepartmentHead,
  updatePerson,
  type ActionState,
  type PersonResult,
} from "./actions";
import { NEW_DESIGNATION, PEOPLE_TABLE, type PersonRow, type StandIn } from "./people-table";

type DepartmentOption = { id: string; path: string; headUserId: string | null; headName: string | null };
type DesignationOption = { id: string; name: string };
type StaffOption = { userId: string; name: string; email: string };

const initial: ActionState = { error: null, success: null };

function Status({ person }: { person: PersonRow }) {
  return person.pending ? (
    <StatusChip tone="warning" icon={Clock}>
      Hasn&apos;t signed in yet
    </StatusChip>
  ) : (
    <StatusChip tone="success" icon={CircleCheck}>
      Active
    </StatusChip>
  );
}

export function PeopleView({
  rows,
  total,
  params,
  everyone,
  departments,
  designations,
  roleGroups,
  timeZone,
  staff,
  hasDirector,
  inBrowser = false,
}: {
  rows: PersonRow[];
  total: number;
  params: TableParams;
  /** People in the organisation before any search. */
  everyone: number;
  departments: DepartmentOption[];
  /** The client's list of designations, by name. */
  designations: DesignationOption[];
  roleGroups: RoleGroup[];
  timeZone: string;
  /** Everyone on the staff (all pages), for the stand-in picker. */
  staff: StaffOption[];
  /** Someone holds the Director role (the top of the hierarchy). */
  /** Everyone is in the browser (TanStack Query). */
  inBrowser?: boolean;
  hasDirector: boolean;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [removeId, setRemoveId] = useState<string | null>(null);
  const [standInFor, setStandInFor] = useState<PersonRow | null>(null);
  const [headFor, setHeadFor] = useState<PersonRow | null>(null);
  const [notice, setNotice] = useState<PersonResult>(initial);
  // The details modal closes on Done; a new result (a new object) opens it again.
  const [closedFor, setClosedFor] = useState<PersonResult | null>(null);
  const [busy, startTransition] = useTransition();

  const index = rows.findIndex((r) => r.membershipId === openId);
  const open = index >= 0 ? rows[index] : null;
  const editing = rows.find((r) => r.membershipId === editId) ?? null;
  const removing = rows.find((r) => r.membershipId === removeId) ?? null;

  const columns: ColumnDef<PersonRow, unknown>[] = [
    {
      id: "name",
      header: "Name",
      meta: { priority: 0 },
      cell: ({ row }) => (
        <span className="flex min-w-0 items-center gap-2.5">
          <Avatar name={row.original.name} />
          <span className="flex min-w-0 flex-col">
            <span className="truncate font-medium">
              {row.original.name}
              {row.original.isMe && <span className="font-normal text-text-3"> (you)</span>}
            </span>
            <span className="truncate text-small text-text-3">{row.original.email}</span>
          </span>
        </span>
      ),
    },
    {
      id: "designation",
      header: "Designation",
      meta: { priority: 2 },
      cell: ({ row }) => <span className="block max-w-[220px] truncate text-text-2">{row.original.designation ?? "—"}</span>,
    },
    {
      id: "roles",
      header: "Roles",
      meta: { priority: 1 },
      cell: ({ row }) => <span className="block max-w-[280px] truncate text-text-2">{roleSummary(row.original.roles)}</span>,
    },
    {
      id: "department",
      header: "Department",
      meta: { priority: 2 },
      cell: ({ row }) => (
        <span className="block max-w-[260px] truncate text-text-2">{row.original.departmentPath ?? "—"}</span>
      ),
    },
    {
      id: "status",
      header: "Status",
      meta: { priority: 1 },
      cell: ({ row }) => <Status person={row.original} />,
    },
    {
      id: "added",
      header: "Added",
      meta: { priority: 3 },
      cell: ({ row }) => <span className="tabular-nums">{formatDate(row.original.addedAt, timeZone)}</span>,
    },
  ];

  function run(task: () => Promise<PersonResult>, after?: () => void) {
    startTransition(async () => {
      const result = await task();
      setNotice(result);
      if (!result.error) after?.();
    });
  }

  return (
    <>
      <NoticeToast notice={notice} />
      {/* The new sign-in details, once (owner, 22-11-2026). */}
      {notice.account && closedFor !== notice && <AccountDetailsDialog account={notice.account} onClose={() => setClosedFor(notice)} />}

      <DataTable
        id="people"
        noun={{ one: "person", many: "people" }}
        columns={columns}
        rows={rows}
        total={total}
        getRowId={(r) => r.membershipId}
        params={params}
        defaults={PEOPLE_TABLE}
        searchPlaceholder="Search by name, email, designation, role or department"
        inBrowser={inBrowser}
        openRowId={openId}
        onOpenRow={(r) => setOpenId((cur) => (cur === r.membershipId ? null : r.membershipId))}
        toolbar={
          <Button onClick={() => setInviteOpen(true)}>
            <UserPlus aria-hidden /> Add person
          </Button>
        }
        rowMenu={(r) => (
          <>
            <DropdownMenuItem onSelect={() => setOpenId(r.membershipId)}>
              <Eye aria-hidden /> Open details
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => setEditId(r.membershipId)}>
              <Pencil aria-hidden /> Edit designation, roles and department
            </DropdownMenuItem>
            {r.pending && (
              <DropdownMenuItem onSelect={() => run(() => resendInvite(r.userId))}>
                <Mail aria-hidden /> Send a new temporary password
              </DropdownMenuItem>
            )}
            {!r.isMe && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem variant="destructive" onSelect={() => setRemoveId(r.membershipId)}>
                  <UserMinus aria-hidden /> Remove from organisation…
                </DropdownMenuItem>
              </>
            )}
          </>
        )}
        renderCard={(r) => (
          <span className="grid grid-cols-[1fr_auto] items-start gap-x-3 gap-y-1">
            <span className="flex min-w-0 flex-col">
              <span className="truncate text-sm font-medium">{r.name}</span>
              <span className="truncate text-small text-text-3">{r.designation ? `${r.designation} · ${r.email}` : r.email}</span>
            </span>
            <Status person={r} />
            <span className="col-span-2 truncate text-small text-text-2">
              {roleSummary(r.roles)}
              {r.departmentPath ? ` · ${r.departmentPath}` : ""}
            </span>
          </span>
        )}
        empty={
          everyone === 0 ? (
            <TableMessage
              icon={Users}
              actions={
                <Button onClick={() => setInviteOpen(true)}>
                  <UserPlus aria-hidden /> Add person
                </Button>
              }
            >
              No one here yet. Invite the people who will use AssetNXG.
            </TableMessage>
          ) : undefined
        }
      />

      <DetailDrawer open={open !== null} onOpenChange={(o) => !o && setOpenId(null)} width={480}>
        {open && (
          <>
            <DrawerHeader
              title={open.isMe ? `${open.name} (you)` : open.name}
              chips={<Status person={open} />}
              actions={
                <>
                  <Button onClick={() => setEditId(open.membershipId)}>
                    <Pencil aria-hidden /> Edit
                  </Button>
                  {open.pending && (
                    <Button variant="secondary" loading={busy} onClick={() => run(() => resendInvite(open.userId), () => setOpenId(null))}>
                      <Mail aria-hidden /> Send a new temporary password
                    </Button>
                  )}
                  {!open.isMe && (
                    <Button variant="ghost" onClick={() => setRemoveId(open.membershipId)}>
                      <UserMinus aria-hidden /> Remove
                    </Button>
                  )}
                </>
              }
            />
            <DrawerBody>
              <DrawerSection title="Contact">
                <DrawerFacts
                  items={[
                    { label: "Email", value: open.email },
                    { label: "Phone", value: open.phone || "—" },
                  ]}
                />
              </DrawerSection>
              <DrawerSection title="In this organisation">
                <DrawerFacts
                  items={[
                    { label: "Designation", value: open.designation ?? "—" },
                    { label: "Roles", value: roleSummary(open.roles) },
                    { label: "Department", value: open.departmentPath ?? "—" },
                    { label: "Added", value: formatDate(open.addedAt, timeZone) },
                    {
                      label: "First signed in",
                      value: open.firstSignedInAt ? formatDate(open.firstSignedInAt, timeZone) : "Not yet",
                    },
                  ]}
                />
              </DrawerSection>
              <DrawerSection title="Approvals">
                <ApprovalFacts
                  person={open}
                  hasDirector={hasDirector}
                  timeZone={timeZone}
                  busy={busy}
                  onAdd={() => setStandInFor(open)}
                  onRemove={(id) => run(() => removeStandIn(id))}
                  onMakeHead={() => setHeadFor(open)}
                  onStopHead={(departmentId) => run(() => setDepartmentHead(departmentId, null))}
                />
              </DrawerSection>
              <p className="text-small text-text-3">
                Name and phone are changed by the person, from their account menu.
              </p>
            </DrawerBody>
            <DrawerFooter
              position={`${index + 1} of ${rows.length} on this page`}
              onPrevious={index > 0 ? () => setOpenId(rows[index - 1].membershipId) : undefined}
              onNext={index < rows.length - 1 ? () => setOpenId(rows[index + 1].membershipId) : undefined}
            />
          </>
        )}
      </DetailDrawer>

      {/* Mounted only while open, so each invite starts with a clean form. */}
      {inviteOpen && (
        <InviteDialog
          onOpenChange={setInviteOpen}
          departments={departments}
          designations={designations}
          roleGroups={roleGroups}
          onDone={(result) => {
            setInviteOpen(false);
            setNotice(result);
          }}
        />
      )}

      {editing && (
        <EditDialog
          key={editing.membershipId}
          person={editing}
          departments={departments}
          designations={designations}
          roleGroups={roleGroups}
          onOpenChange={(o) => !o && setEditId(null)}
          onDone={(message) => {
            setEditId(null);
            setNotice({ error: null, success: message });
          }}
        />
      )}

      {headFor && (
        <HeadDialog
          person={headFor}
          departments={departments.filter((d) => !headFor.heads.some((h) => h.id === d.id))}
          onOpenChange={(o) => !o && setHeadFor(null)}
          onDone={(message) => {
            setHeadFor(null);
            setNotice({ error: null, success: message });
          }}
        />
      )}

      {standInFor && (
        <StandInDialog
          person={standInFor}
          staff={staff.filter((p) => p.userId !== standInFor.userId)}
          onOpenChange={(o) => !o && setStandInFor(null)}
          onDone={(message) => {
            setStandInFor(null);
            setNotice({ error: null, success: message });
          }}
        />
      )}

      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(o) => !o && setRemoveId(null)}
        title={`Remove ${removing?.name ?? "this person"}?`}
        description="They can no longer sign in to this organisation. Their past work stays on record. You can invite them again later."
        confirmLabel="Remove"
        pending={busy}
        onConfirm={() => {
          const id = removeId;
          if (!id) return;
          run(
            () => removePerson(id),
            () => {
              setRemoveId(null);
              if (openId === id) setOpenId(null);
            },
          );
        }}
      />
    </>
  );
}

// ───────────── Invite ─────────────

function InviteDialog({
  onOpenChange,
  departments,
  designations,
  roleGroups,
  onDone,
}: {
  onOpenChange: (open: boolean) => void;
  departments: DepartmentOption[];
  designations: DesignationOption[];
  roleGroups: RoleGroup[];
  onDone: (result: PersonResult) => void;
}) {
  const form = useZodForm<InviteValues>(inviteSchema, { email: "", fullName: "", phone: "", designationId: "", newDesignation: "", departmentId: "", roles: [] });
  const [pending, start] = useTransition();
  const submit = form.handleSubmit((v) =>
    start(async () => {
      const result = await invitePerson(v);
      if (result.error) form.setError("root.server", { message: result.error });
      else onDone(result);
    }),
  );

  return (
    <Dialog open onOpenChange={(o) => !pending && onOpenChange(o)}>
      <DialogContent size="md">
        <FormProvider {...form}>
          <form onSubmit={submit} noValidate className="contents">
            <DialogHeader>
              <DialogTitle className="text-card-title">Add a person</DialogTitle>
              <DialogDescription>
                Their account is made with a temporary password, sent to them by email; they choose their own when they first sign in. Someone who already uses AssetNXG can sign in straight away.
              </DialogDescription>
            </DialogHeader>
            <div className="flex flex-col gap-4">
              <FormText label="Email" name="email" type="email" autoComplete="off" required />
              <div className="grid gap-4 sm:grid-cols-2">
                <FormText label="Full name" name="fullName" autoComplete="off" required />
                <FormText label="Mobile number" name="phone" type="tel" autoComplete="off" optional />
              </div>
              <DesignationSelect designations={designations} />
              <DepartmentSelect departments={departments} />
              <RolePicker roleGroups={roleGroups} />
              <FormRootError />
            </div>
            <DialogFooter>
              <Button type="button" variant="secondary" disabled={pending} onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button type="submit" loading={pending}>
                Add person
              </Button>
            </DialogFooter>
          </form>
        </FormProvider>
      </DialogContent>
    </Dialog>
  );
}

// ───────────── Edit ─────────────

function EditDialog({
  person,
  departments,
  designations,
  roleGroups,
  onOpenChange,
  onDone,
}: {
  person: PersonRow;
  departments: DepartmentOption[];
  designations: DesignationOption[];
  roleGroups: RoleGroup[];
  onOpenChange: (open: boolean) => void;
  onDone: (message: string) => void;
}) {
  const offered = new Set(roleGroups.flatMap((g) => g.roles.map((r) => r.role)));
  const hidden = person.roles.filter((r) => !offered.has(r));
  const form = useZodForm<EditPersonValues>(editPersonSchema(person.isMe), {
    designationId: person.designationId ?? "",
    newDesignation: "",
    departmentId: person.departmentId ?? "",
    // Roles of a module that is off stay; the server keeps them.
    roles: person.roles.filter((r) => offered.has(r)),
  });
  const [pending, start] = useTransition();
  const submit = form.handleSubmit((v) =>
    start(async () => {
      const result = await updatePerson(person.membershipId, v);
      if (result.error) form.setError("root.server", { message: result.error });
      else onDone(`${person.name}: ${(result.success ?? "Saved.").toLowerCase()}`);
    }),
  );

  return (
    <Dialog open onOpenChange={(o) => !pending && onOpenChange(o)}>
      <DialogContent size="md">
        <FormProvider {...form}>
          <form onSubmit={submit} noValidate className="contents">
            <DialogHeader>
              <DialogTitle className="text-card-title">Edit {person.name}</DialogTitle>
              <DialogDescription>{person.email}</DialogDescription>
            </DialogHeader>
            <div className="flex flex-col gap-4">
              <DesignationSelect designations={designations} />
              <DepartmentSelect departments={departments} />
              {person.isMe ? (
                <p className="text-small text-text-2">
                  Your roles: {roleSummary(person.roles)}. You can&apos;t change your own roles; ask another Admin.
                </p>
              ) : (
                <>
                  <RolePicker roleGroups={roleGroups} />
                  {hidden.length > 0 && (
                    <p className="text-small text-text-3">Also kept: {hidden.map((r) => ROLE_LABELS[r]).join(", ")} (for a module that is switched off).</p>
                  )}
                </>
              )}
              <FormRootError />
            </div>
            <DialogFooter>
              <Button type="button" variant="secondary" disabled={pending} onClick={() => onOpenChange(false)}>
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

// ───────────── Approvals ─────────────

function StandInLine({ s, timeZone }: { s: StandIn; timeZone: string }) {
  return (
    <span className="flex min-w-0 flex-col">
      <span>
        <span className="font-medium">{s.otherName}</span>, {formatDate(s.startsOn, timeZone)} to{" "}
        {formatDate(s.endsOn, timeZone)}
        {s.activeToday && <span className="text-text-3"> (now)</span>}
      </span>
      {s.reason && <span className="text-small text-text-3">{s.reason}</span>}
    </span>
  );
}

function ApprovalFacts({
  person,
  hasDirector,
  timeZone,
  busy,
  onAdd,
  onRemove,
  onMakeHead,
  onStopHead,
}: {
  person: PersonRow;
  hasDirector: boolean;
  timeZone: string;
  busy: boolean;
  onAdd: () => void;
  onRemove: (id: string) => void;
  onMakeHead: () => void;
  onStopHead: (departmentId: string) => void;
}) {
  const approval = person.approval;
  return (
    <div className="flex flex-col gap-4 text-cell">
      <div className="flex flex-col gap-2">
        <span className="text-small text-text-3">Head of (approves these departments&apos; requisitions)</span>
        {person.heads.length === 0 ? (
          <span className="text-text-2">No department</span>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {person.heads.map((h) => (
              <li key={h.id} className="flex items-center justify-between gap-2">
                <span className="font-medium">{h.path}</span>
                <Button variant="ghost" size="icon-sm" aria-label={"Stop being head of " + h.path} disabled={busy} onClick={() => onStopHead(h.id)}>
                  <X aria-hidden />
                </Button>
              </li>
            ))}
          </ul>
        )}
        <div>
          <Button variant="secondary" size="sm" onClick={onMakeHead}>
            <Crown aria-hidden /> Make head of a department…
          </Button>
        </div>
      </div>

      <div className="flex flex-col gap-1">
        <span className="text-small text-text-3">Their requisitions go first to</span>
        <span>{approval ? approval.note : "—"}</span>
        {approval?.toDirectorRole && !hasDirector && (
          <span className="flex items-start gap-1.5 text-small text-warning-ink">
            <TriangleAlert aria-hidden className="mt-0.5 size-3.5 flex-none" />
            No one has the Director role yet. Give it to someone, or set a head for their department.
          </span>
        )}
      </div>

      <div className="flex flex-col gap-2">
        <span className="text-small text-text-3">Stand-ins while they are away</span>
        {person.standIns.length === 0 ? (
          <span className="text-text-2">None</span>
        ) : (
          <ul className="flex flex-col gap-2">
            {person.standIns.map((s) => (
              <li key={s.id} className="flex items-start justify-between gap-2">
                <StandInLine s={s} timeZone={timeZone} />
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={"Remove stand-in " + s.otherName}
                  disabled={busy}
                  onClick={() => onRemove(s.id)}
                >
                  <X aria-hidden />
                </Button>
              </li>
            ))}
          </ul>
        )}
        <div>
          <Button variant="secondary" size="sm" onClick={onAdd}>
            <CalendarClock aria-hidden /> Add a stand-in
          </Button>
        </div>
      </div>

      {person.standingInFor.length > 0 && (
        <div className="flex flex-col gap-2">
          <span className="text-small text-text-3">They stand in for</span>
          <ul className="flex flex-col gap-2">
            {person.standingInFor.map((s) => (
              <li key={s.id}>
                <StandInLine s={s} timeZone={timeZone} />
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function HeadDialog({
  person,
  departments,
  onOpenChange,
  onDone,
}: {
  person: PersonRow;
  /** Departments they don't head yet. */
  departments: DepartmentOption[];
  onOpenChange: (open: boolean) => void;
  onDone: (message: string) => void;
}) {
  const form = useZodForm<HeadValues>(headSchema, { departmentId: "" });
  const departmentId = useWatch({ control: form.control, name: "departmentId" });
  const [pending, startTransition] = useTransition();
  const chosen = departments.find((d) => d.id === departmentId) ?? null;
  const submit = form.handleSubmit((v) =>
    startTransition(async () => {
      const result = await setDepartmentHead(v.departmentId, person.userId);
      if (result.error) form.setError("root.server", { message: result.error });
      else onDone(result.success ?? "Saved.");
    }),
  );

  return (
    <Dialog open onOpenChange={(o) => !pending && onOpenChange(o)}>
      <DialogContent size="md">
        <FormProvider {...form}>
          <form noValidate className="contents" onSubmit={submit}>
            <DialogHeader>
              <DialogTitle className="text-card-title">Make {person.name} a head of department</DialogTitle>
              <DialogDescription>
                The department&apos;s requisitions go to them for the first approval. Their own requisitions go to the department above.
              </DialogDescription>
            </DialogHeader>
            <div className="flex flex-col gap-4">
              {departments.length === 0 ? (
                <p className="text-small text-text-2">{person.heads.length ? "They already head every department." : "Add departments on the Departments tab first."}</p>
              ) : (
                <FormSelect
                  label="Department"
                  name="departmentId"
                  onChange={() => form.clearErrors("root.server")}
                  options={[
                    { value: "", label: "Choose a department" },
                    ...departments.map((d) => ({ value: d.id, label: `${d.path}${d.headName ? ` (head now: ${d.headName})` : " (no head)"}` })),
                  ]}
                />
              )}
              {chosen?.headName && (
                <Alert tone="warning">
                  {chosen.headName} is the head of {chosen.path} now and stops being its head. Requests already waiting for their approval stay with them; new ones go to{" "}
                  {person.name}.
                </Alert>
              )}
              <FormRootError />
            </div>
            <DialogFooter>
              <Button type="button" variant="secondary" disabled={pending} onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button type="submit" loading={pending} disabled={departments.length === 0}>
                Make head
              </Button>
            </DialogFooter>
          </form>
        </FormProvider>
      </DialogContent>
    </Dialog>
  );
}

function StandInDialog({
  person,
  staff,
  onOpenChange,
  onDone,
}: {
  person: PersonRow;
  staff: StaffOption[];
  onOpenChange: (open: boolean) => void;
  onDone: (message: string) => void;
}) {
  const form = useZodForm<StandInValues>(standInSchema(), { toUserId: "", startsOn: "", endsOn: "", reason: "" });
  const [pending, start] = useTransition();
  const submit = form.handleSubmit((v) =>
    start(async () => {
      const result = await addStandIn(person.userId, v);
      if (result.error) form.setError("root.server", { message: result.error });
      else onDone(result.success ?? "Stand-in added.");
    }),
  );

  return (
    <Dialog open onOpenChange={(o) => !pending && onOpenChange(o)}>
      <DialogContent size="md">
        <FormProvider {...form}>
          <form onSubmit={submit} noValidate className="contents">
            <DialogHeader>
              <DialogTitle className="text-card-title">Stand-in for {person.name}</DialogTitle>
              <DialogDescription>
                Between these dates, approvals that would go to {person.name} go to the stand-in instead. A stand-in never approves their own requisitions, and a head&apos;s own
                requisitions still go up.
              </DialogDescription>
            </DialogHeader>
            <div className="flex flex-col gap-4">
              <FormSelect label="Stand-in" name="toUserId" options={[{ value: "", label: "Choose a person" }, ...staff.map((p) => ({ value: p.userId, label: p.name + " · " + p.email }))]} />
              <div className="grid gap-4 sm:grid-cols-2">
                <FormDate label="First day" name="startsOn" />
                <FormDate label="Last day" name="endsOn" />
              </div>
              <FormText label="Reason" name="reason" optional maxLength={200} placeholder="e.g. On leave" />
              <FormRootError />
            </div>
            <DialogFooter>
              <Button type="button" variant="secondary" disabled={pending} onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button type="submit" loading={pending}>
                Add stand-in
              </Button>
            </DialogFooter>
          </form>
        </FormProvider>
      </DialogContent>
    </Dialog>
  );
}

// ───────────── Shared fields ─────────────

/** One from the client's list, none, or a new one typed in (added to the
 *  list when the form is saved). */
function DesignationSelect({ designations }: { designations: DesignationOption[] }) {
  const value = useWatch({ name: "designationId" }) as string;
  return (
    <div className="flex flex-col gap-2">
      <FormSelect
        label="Designation"
        name="designationId"
        optional
        options={[
          { value: "", label: "No designation" },
          ...designations.map((d) => ({ value: d.id, label: d.name })),
          { value: NEW_DESIGNATION, label: "Add a new designation…" },
        ]}
        help={value === NEW_DESIGNATION ? undefined : "Their job title, e.g. Assistant Professor. It gives no access; roles do."}
      />
      {value === NEW_DESIGNATION && (
        <FormText
          label="New designation"
          name="newDesignation"
          maxLength={80}
          autoComplete="off"
          autoFocus
          placeholder="e.g. Lab Technician"
          help="Added to the list for everyone in this organisation."
        />
      )}
    </div>
  );
}

function DepartmentSelect({ departments }: { departments: DepartmentOption[] }) {
  return (
    <FormSelect
      label="Department"
      name="departmentId"
      options={[{ value: "", label: "No department" }, ...departments.map((d) => ({ value: d.id, label: d.path }))]}
      help={departments.length === 0 ? "Add departments on the Departments tab." : "Their requisitions go to this department's head for approval."}
    />
  );
}

/** The roles, by group; one list of ticks across the groups ("roles"). */
function RolePicker({ roleGroups }: { roleGroups: RoleGroup[] }) {
  const error = useFieldError("roles");
  return (
    <div className="flex flex-col gap-3">
      {roleGroups.map((group) => (
        <FormCheckList
          key={group.label}
          name="roles"
          boxed
          legend={group.label}
          showError={false}
          options={group.roles.map((r) => ({ value: r.role, label: ROLE_LABELS[r.role], description: r.description }))}
        />
      ))}
      {error && <p className="text-xs leading-4 font-medium text-danger dark:text-danger-ink">{error}</p>}
    </div>
  );
}
