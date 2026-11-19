"use client";

import { useState, type ReactNode } from "react";
import {
  Building2,
  CalendarClock,
  CircleAlert,
  ClipboardCheck,
  ImageIcon,
  MapPin,
  Minus,
  Package,
  Plus,
  Sparkles,
  StickyNote,
  Trash2,
  User,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import { BottomSheet, Button, Card, CardTitle, IconButton, IdText, SelectField, TextAreaField, TextButton, TextField } from "@/components/field";
import { evidenceSrc } from "@/lib/evidence";
import { addFieldVendor } from "../actions";

// The pieces of the job screen (v1 Sections), apart from its state and saving.

export function AssetSummary({
  kind,
  name,
  code,
  place,
  pills,
  facts,
}: {
  kind: "Preventive" | "Breakdown" | "Cleaning" | "Inspection";
  name: string;
  code?: string | null;
  place?: string;
  pills: ReactNode;
  facts: { label: string; value?: string | null; tone?: "danger" }[];
}) {
  const Icon = { Preventive: CalendarClock, Breakdown: Wrench, Cleaning: Sparkles, Inspection: ClipboardCheck }[kind];
  return (
    <Card>
      <div className="flex items-start gap-3">
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-primary-weak">
          <Icon className="h-6 w-6 text-primary" strokeWidth={2} aria-hidden />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-[3px]">
          <span className="text-[19px] leading-tight font-bold">{name}</span>
          {code ? <IdText className="text-sm">{code}</IdText> : null}
        </div>
      </div>
      {place ? (
        <div className="flex items-center gap-[7px] text-[15px] text-text-2">
          <MapPin className="h-4 w-4 shrink-0" strokeWidth={2} aria-hidden />
          <span>{place}</span>
        </div>
      ) : null}
      <div className="flex flex-wrap gap-1.5">{pills}</div>
      <dl className="m-0 grid grid-cols-2 gap-x-4 gap-y-3">
        {facts.map((f) => (
          <div key={f.label} className="flex min-w-0 flex-col gap-0.5">
            <dt className="text-sm text-text-2">{f.label}</dt>
            <dd className={f.tone === "danger" ? "m-0 text-base font-semibold text-danger" : "m-0 text-base font-medium text-text"}>{f.value || "—"}</dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}

/** A numbered step of the job, with an anchor a problem on save scrolls to. */
export function Step({ id, icon, title, aside, children }: { id?: string; icon: LucideIcon; title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <Card id={id} className="scroll-mt-4 gap-3">
      <CardTitle icon={icon} aside={aside}>
        {title}
      </CardTitle>
      {children}
    </Card>
  );
}

export function StepError({ children }: { children?: ReactNode }) {
  if (!children) return null;
  return (
    <p className="m-0 flex items-center gap-1.5 text-[15px] font-medium text-danger">
      <CircleAlert className="h-4 w-4 shrink-0" strokeWidth={2.25} aria-hidden />
      {children}
    </p>
  );
}

/** The complaint that started the job, from the person who raised it. */
export function ReportedIssue({ ticket, text, who, when, photos = [] }: { ticket: string; text: string; who?: string; when?: string; photos?: string[] }) {
  return (
    <Card className="gap-2">
      <CardTitle icon={CircleAlert} aside={<IdText>{ticket}</IdText>}>
        Reported issue
      </CardTitle>
      <p className="m-0 text-[17px] leading-relaxed whitespace-pre-line">{text}</p>
      {photos.length ? (
        <div className="flex flex-wrap gap-2">
          {photos.map((p) => (
            <a key={p} href={evidenceSrc(p)} target="_blank" rel="noreferrer" aria-label="Open the reported photo">
              {/* eslint-disable-next-line @next/next/no-img-element -- an uploaded photo behind a signed link */}
              <img src={evidenceSrc(p)} alt="" className="h-20 w-20 rounded-[10px] object-cover" />
            </a>
          ))}
        </div>
      ) : null}
      {who ? (
        <div className="flex items-center gap-[7px] text-[15px] text-text-2">
          <User className="h-4 w-4 shrink-0" strokeWidth={2} aria-hidden />
          {who}
        </div>
      ) : null}
      {when ? <p className="m-0 text-sm text-text-2">{when}</p> : null}
    </Card>
  );
}

/** A photo already on a finished record. */
export function PhotoView({ label, path }: { label: string; path?: string | null }) {
  const src = evidenceSrc(path);
  return (
    <div className="flex items-center gap-3 rounded-[14px] border-[1.5px] border-border p-2.5">
      <span className="flex h-[72px] w-[72px] shrink-0 items-center justify-center overflow-hidden rounded-[10px] bg-border">
        {src ? (
          <a href={src} target="_blank" rel="noreferrer" aria-label={`Open ${label}`} className="h-full w-full">
            {/* eslint-disable-next-line @next/next/no-img-element -- an uploaded photo behind a signed link */}
            <img src={src} alt="" className="h-full w-full object-cover" />
          </a>
        ) : (
          <ImageIcon className="h-6 w-6 text-white" strokeWidth={1.75} aria-hidden />
        )}
      </span>
      <div className="flex flex-col gap-0.5">
        <span className="text-base font-semibold">{label}</span>
        <span className="text-sm text-text-2">{src ? "Tap to open" : "No photo was taken"}</span>
      </div>
    </div>
  );
}

export type Part = { name: string; qty: number; notes?: string };

export function PartsList({ parts, onChange, readOnly }: { parts: Part[]; onChange: (p: Part[]) => void; readOnly: boolean }) {
  const [adding, setAdding] = useState(false);
  const setQty = (i: number, q: number) => onChange(parts.map((p, j) => (j === i ? { ...p, qty: Math.min(999, Math.max(1, q)) } : p)));
  return (
    <>
      {parts.length === 0 ? <p className="m-0 text-[15px] text-text-2">{readOnly ? "No parts were used." : "No parts added."}</p> : null}
      {parts.length ? (
        <ul className="m-0 flex list-none flex-col p-0">
          {parts.map((p, i) => (
            <li key={`${p.name}-${i}`} className="flex min-h-14 items-center gap-2 border-b border-border py-1.5 last:border-b-0">
              <div className="min-w-0 flex-1">
                <div className="text-base font-medium">{p.name}</div>
                {p.notes ? <div className="text-sm text-text-2">{p.notes}</div> : null}
              </div>
              {readOnly ? (
                <span className="font-semibold tabular-nums">× {p.qty}</span>
              ) : (
                <>
                  <div className="flex items-center rounded-xl border-[1.5px] border-border-strong">
                    <IconButton icon={Minus} label={`One less ${p.name}`} onClick={() => setQty(i, p.qty - 1)} disabled={p.qty <= 1} />
                    <span className="min-w-7 text-center text-[17px] font-semibold tabular-nums" aria-label={`Quantity ${p.qty}`}>
                      {p.qty}
                    </span>
                    <IconButton icon={Plus} label={`One more ${p.name}`} onClick={() => setQty(i, p.qty + 1)} />
                  </div>
                  <IconButton icon={Trash2} label={`Remove ${p.name}`} onClick={() => onChange(parts.filter((_, j) => j !== i))} />
                </>
              )}
            </li>
          ))}
        </ul>
      ) : null}
      {!readOnly ? (
        <Button variant="secondary" size="md" icon={Plus} onClick={() => setAdding(true)}>
          Add part
        </Button>
      ) : null}
      {adding ? (
        <AddPartSheet
          onClose={() => setAdding(false)}
          onAdd={(part) => {
            onChange([...parts, part]);
            setAdding(false);
          }}
        />
      ) : null}
    </>
  );
}

function AddPartSheet({ onClose, onAdd }: { onClose: () => void; onAdd: (p: Part) => void }) {
  const [name, setName] = useState("");
  const [qty, setQty] = useState("1");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | undefined>();
  const add = () => {
    if (!name.trim()) return setError("Enter the part's name.");
    onAdd({ name: name.trim().slice(0, 120), qty: Math.min(999, Math.max(1, Math.round(Number(qty)) || 1)), notes: notes.trim() || undefined });
  };
  return (
    <BottomSheet title="Add part" onClose={onClose}>
      <h2 className="m-0 flex items-center gap-2 text-[22px] font-bold">
        <Package className="h-6 w-6" strokeWidth={2} aria-hidden />
        Add part
      </h2>
      <TextField label="Part" required value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Air filter element" error={error} autoFocus />
      <TextField label="Quantity" type="number" inputMode="numeric" min={1} max={999} value={qty} onChange={(e) => setQty(e.target.value)} />
      <TextField label="Note" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Optional, e.g. litres, size" />
      <div className="flex flex-col gap-2.5">
        <Button icon={Plus} onClick={add}>
          Add part
        </Button>
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
      </div>
    </BottomSheet>
  );
}

export function NoteSheet({ step, value, onSave, onClose }: { step: string; value: string; onSave: (v: string) => void; onClose: () => void }) {
  const [text, setText] = useState(value);
  return (
    <BottomSheet title="Note" onClose={onClose}>
      <div>
        <h2 className="m-0 flex items-center gap-2 text-[22px] font-bold">
          <StickyNote className="h-6 w-6" strokeWidth={2} aria-hidden />
          Note
        </h2>
        <p className="m-0 text-base text-text-2">{step}</p>
      </div>
      <TextAreaField label="What you found or did" rows={3} maxLength={500} value={text} onChange={(e) => setText(e.target.value)} placeholder="e.g. Topped up 0.5 L" autoFocus />
      <div className="flex flex-col gap-2.5">
        <Button onClick={() => onSave(text.trim())}>Save note</Button>
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
      </div>
    </BottomSheet>
  );
}

/** What the office wrote: the job's scope and the instructions at assignment. */
export function OfficeNotes({ scope, instructions }: { scope?: string | null; instructions?: string | null }) {
  if (!scope?.trim() && !instructions?.trim()) return null;
  return (
    <Card className="gap-2 border-primary-weak bg-primary-weak/40">
      <CardTitle icon={Building2}>From the office</CardTitle>
      {scope?.trim() ? (
        <div className="flex flex-col gap-0.5">
          <span className="text-sm font-semibold text-text-2">Job details</span>
          <p className="m-0 text-[17px] leading-relaxed whitespace-pre-line">{scope}</p>
        </div>
      ) : null}
      {instructions?.trim() ? (
        <div className="flex flex-col gap-0.5">
          <span className="text-sm font-semibold text-text-2">Instructions</span>
          <p className="m-0 text-[17px] leading-relaxed whitespace-pre-line">{instructions}</p>
        </div>
      ) : null}
    </Card>
  );
}

export type VendorOption = { id: string; name: string; phone: string | null };

/** Choosing a vendor, with "Add a vendor" for a technician (v1 0052). */
export function VendorPicker({
  vendors,
  value,
  onChange,
  error,
  canAdd,
}: {
  vendors: VendorOption[];
  value: string;
  onChange: (id: string, added?: VendorOption) => void;
  error?: string;
  canAdd: boolean;
}) {
  const [adding, setAdding] = useState(false);
  return (
    <div className="flex flex-col gap-1">
      <SelectField
        label="Vendor"
        required
        placeholder="Choose the vendor"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        error={error}
        options={vendors.map((v) => ({ value: v.id, label: v.name }))}
      />
      {canAdd ? (
        <TextButton className="self-start" onClick={() => setAdding(true)}>
          <Plus className="h-4 w-4" strokeWidth={2} aria-hidden />
          Add a vendor not in the list
        </TextButton>
      ) : null}
      {adding ? (
        <AddVendorSheet
          onClose={() => setAdding(false)}
          onAdded={(v) => {
            onChange(v.id, v);
            setAdding(false);
          }}
        />
      ) : null}
    </div>
  );
}

function AddVendorSheet({ onClose, onAdded }: { onClose: () => void; onAdded: (v: VendorOption) => void }) {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [contact, setContact] = useState("");
  const [errors, setErrors] = useState<{ name?: string; phone?: string; save?: string }>({});
  const [busy, setBusy] = useState(false);
  const save = async () => {
    const next = { name: name.trim() ? undefined : "Enter the vendor's name.", phone: phone.trim() ? undefined : "Enter a phone number." };
    setErrors(next);
    if (next.name || next.phone) return;
    setBusy(true);
    const r = await addFieldVendor(name, phone, contact);
    setBusy(false);
    if (r.id) onAdded({ id: r.id, name: name.trim(), phone: phone.trim() });
    else setErrors({ save: r.error ?? "That didn't work. Try again." });
  };
  return (
    <BottomSheet title="Add a vendor" onClose={onClose} preventClose={busy}>
      <div>
        <h2 className="m-0 text-[22px] font-bold">Add a vendor</h2>
        <p className="m-0 text-base text-text-2">The office can add their email, address and contracts later.</p>
      </div>
      <TextField label="Vendor / workshop name" required value={name} onChange={(e) => setName(e.target.value)} error={errors.name} placeholder="e.g. CoolFix Workshop" autoFocus />
      <TextField label="Phone" required type="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} error={errors.phone} placeholder="10-digit number" />
      <TextField label="Contact person" value={contact} onChange={(e) => setContact(e.target.value)} />
      {errors.save ? <StepError>{errors.save}</StepError> : null}
      <div className="flex flex-col gap-2.5">
        <Button icon={Plus} loading={busy} onClick={() => void save()}>
          Add vendor
        </Button>
        <Button variant="secondary" disabled={busy} onClick={onClose}>
          Cancel
        </Button>
      </div>
    </BottomSheet>
  );
}
