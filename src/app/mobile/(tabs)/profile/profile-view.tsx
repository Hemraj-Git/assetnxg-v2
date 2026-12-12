"use client";

import Link from "next/link";
import { useActionState, useState, useTransition } from "react";
import { ChevronRight, KeyRound, LogOut, Monitor, ShoppingCart, Smartphone, Volume2 } from "lucide-react";
import { signOut } from "@/app/(auth)/sign-in/actions";
import { clearQueryCache } from "@/components/query-provider";
import { BottomSheet, Button, Card, CardTitle, ConfirmSheet, ROLE_ACCENT, SettingRow, Toast, Toggle, type FieldRole } from "@/components/field";
import { useInstalledApp } from "@/components/field/use-device";
import { usePushAlerts } from "@/components/shell/use-push";
import { playChime, unlockAudio, useSoundPreference } from "@/components/shell/use-sound";
import { NewPasswordFields } from "@/components/ui/new-password-fields";
import { PasswordInput } from "@/components/ui/password-input";
import { changePassword, type PasswordState } from "@/lib/account-actions";
import { changePasswordSchema, type ChangePasswordValues } from "@/lib/schemas/auth";
import { FormProvider } from "react-hook-form";
import { useNativeZodForm } from "@/components/form/use-native-zod-form";
import { initials } from "@/lib/initials";
import { switchWorkspace } from "@/lib/workspace-actions";
import { cn } from "cn";

type Person = { name: string; email: string | null; phone: string | null; department: string | null; org: string };

function DetailRow({ label, value }: { label: string; value: string | null }) {
  return (
    <div className="flex flex-col gap-0.5 border-b border-border py-2.5 last:border-b-0">
      <span className="text-sm text-text-2">{label}</span>
      <span className={cn("text-base break-words", value ? "text-text" : "text-text-3 italic")}>{value || "Not set"}</span>
    </div>
  );
}

/** `purchases`: with procurement on (not for guests), how many purchase
 *  requests wait for my decision. `desktop`: they have the desktop pages too. */
export function ProfileView({ role, person, purchases, desktop }: { role: FieldRole; person: Person; purchases: { waiting: number } | null; desktop: boolean }) {
  const guest = role === "Guest";
  const push = usePushAlerts();
  const [soundOn, setSoundOn] = useSoundPreference();
  const installed = useInstalledApp();
  const [changing, setChanging] = useState(false);
  const [askSignOut, setAskSignOut] = useState(false);
  const [signingOut, startSignOut] = useTransition();
  const [toast, setToast] = useState<string | null>(null);
  const [switching, startSwitch] = useTransition();

  return (
    <div className="flex flex-col gap-4 p-4">
      <h1 className="m-0 text-[26px] leading-tight font-bold">Profile</h1>

      <Card className="flex-row items-center gap-3.5">
        <span className={cn("flex h-14 w-14 shrink-0 items-center justify-center rounded-full text-xl font-bold", ROLE_ACCENT[role].badge)} aria-hidden>
          {initials(person.name)}
        </span>
        <div className="flex min-w-0 flex-col gap-1">
          <span className="truncate text-[22px] leading-tight font-bold">{person.name}</span>
          <span className={cn("inline-flex h-6 w-fit items-center rounded-md px-2 text-[13px] font-semibold", ROLE_ACCENT[role].badge)}>
            {role === "Faculty" ? "Staff" : role}
          </span>
        </div>
      </Card>

      {desktop ? (
        <button
          type="button"
          disabled={switching}
          onClick={() => startSwitch(() => switchWorkspace("desktop"))}
          className="flex items-center gap-3 rounded-[14px] border border-primary/40 bg-primary-weak px-4 py-3.5 text-left text-text disabled:opacity-60"
        >
          <Monitor className="h-6 w-6 shrink-0 text-primary" strokeWidth={2} aria-hidden />
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="text-[17px] font-semibold text-primary-ink">{switching ? "Opening Desktop…" : "Switch to Desktop"}</span>
            <span className="text-sm text-text-2">All procurement work, best on a computer</span>
          </span>
          <ChevronRight className="h-5 w-5 shrink-0 text-text-2" strokeWidth={2} aria-hidden />
        </button>
      ) : null}

      {purchases ? (
        <Link href="/mobile/purchases" className="no-underline">
          <Card className="flex-row items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-sunken">
              <ShoppingCart className="h-5 w-5 text-text" strokeWidth={2} aria-hidden />
            </span>
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="text-base font-semibold text-text">Purchase requests</span>
              <span className={cn("text-sm", purchases.waiting ? "font-semibold text-primary-ink" : "text-text-2")}>
                {purchases.waiting ? `${purchases.waiting} waiting for your approval` : "Ask for something to be bought, and approve"}
              </span>
            </span>
            <ChevronRight className="h-5 w-5 text-text-2" strokeWidth={2} aria-hidden />
          </Card>
        </Link>
      ) : null}

      <Card className="gap-0 py-1.5">
        {guest ? <DetailRow label="Visiting as" value="Visitor" /> : <DetailRow label="Department" value={person.department} />}
        <DetailRow label="Organisation" value={person.org} />
        <DetailRow label="Email" value={person.email} />
        <DetailRow label="Phone" value={person.phone} />
      </Card>

      <Card>
        <CardTitle>Alerts</CardTitle>
        <SettingRow
          icon={Smartphone}
          title="Alerts when the app is closed"
          description={
            push.state === "unsupported"
              ? "This browser can't show alerts. Add the app to your home screen, or use Chrome."
              : push.state === "blocked"
                ? "Alerts are blocked for this site in the browser's settings."
                : (push.error ?? (guest ? "Pop-up alerts when your requests change." : "Pop-up alerts for new work and inspections due today."))
          }
        >
          {push.state !== "unsupported" && push.state !== "blocked" ? (
            <Toggle label="Alerts when the app is closed" checked={push.state === "on"} onChange={() => push.toggle()} disabled={push.state === "busy"} />
          ) : null}
        </SettingRow>
        <SettingRow icon={Volume2} title="Sound for new alerts">
          <Toggle
            label="Sound for new alerts"
            checked={soundOn}
            onChange={(on) => {
              setSoundOn(on);
              // Turning it on plays the chime once, so people know the sound.
              if (on) {
                unlockAudio();
                playChime();
              }
            }}
          />
        </SettingRow>
      </Card>

      <Card className="gap-0 py-1.5">
        <CardTitle as="h3">Account</CardTitle>
        {!guest ? (
          <button type="button" onClick={() => setChanging(true)} className="flex min-h-14 items-center gap-3 border-b border-border text-left">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-sunken">
              <KeyRound className="h-5 w-5 text-text" strokeWidth={2} aria-hidden />
            </span>
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="text-base font-semibold text-text">Change password</span>
              <span className="text-sm text-text-2">You stay signed in on this phone</span>
            </span>
            <ChevronRight className="h-5 w-5 text-text-2" strokeWidth={2} aria-hidden />
          </button>
        ) : null}
        <button type="button" onClick={() => setAskSignOut(true)} className="flex min-h-14 items-center gap-3 text-left">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-danger-tint">
            <LogOut className="h-5 w-5 text-danger" strokeWidth={2} aria-hidden />
          </span>
          <span className="flex-1 text-base font-semibold text-danger">Sign out</span>
        </button>
      </Card>

      <p className="m-0 pb-2 text-center text-sm text-text-3">Field Operations · {installed ? "installed app" : "in the browser"}</p>

      {toast && (
        <div className="absolute inset-x-3 bottom-[calc(104px+env(safe-area-inset-bottom))] z-40">
          <Toast onDismiss={() => setToast(null)}>{toast}</Toast>
        </div>
      )}
      {changing && (
        <ChangePasswordSheet
          email={person.email}
          name={person.name}
          onClose={() => setChanging(false)}
          onDone={() => {
            setChanging(false);
            setToast("Password changed. You're still signed in on this phone.");
          }}
        />
      )}
      {askSignOut && (
        <ConfirmSheet
          title="Sign out?"
          body={guest ? "To come back, scan a room's QR code or use Guest access with the same email." : "You'll need your email and password to sign back in."}
          icon={LogOut}
          tone="destructive"
          confirmLabel="Sign out"
          busy={signingOut}
          onCancel={() => setAskSignOut(false)}
          onConfirm={() => {
            // Nothing kept in the browser outlives the session.
            clearQueryCache();
            startSignOut(() => signOut());
          }}
        />
      )}
    </div>
  );
}

function ChangePasswordSheet({ email, name, onClose, onDone }: { email: string | null; name: string; onClose: () => void; onDone: () => void }) {
  const [state, action, pending] = useActionState(async (prev: PasswordState, fd: FormData) => {
    const r = await changePassword(prev, fd);
    if (r.success) onDone();
    return r;
  }, { error: null, success: null } as PasswordState);
  // React Hook Form checks the fields before the post (src/lib/schemas/auth.ts).
  const { form, guard } = useNativeZodForm<ChangePasswordValues>(changePasswordSchema({ email, name }), { current: "", password: "", confirm: "" }, { answer: state, after: () => ({ current: "", password: "", confirm: "" }) });
  const currentError = form.formState.errors.current?.message;
  return (
    <BottomSheet title="Change password" onClose={onClose} preventClose={pending}>
      <h2 className="m-0 text-[22px] leading-tight font-bold">Change password</h2>
      <FormProvider {...form}>
      <form action={action} onSubmit={(e) => void guard(e)} className="flex flex-col gap-4" noValidate>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="field-current-password" className="text-[15px] font-semibold">
            Current password
          </label>
          <PasswordInput id="field-current-password" autoComplete="current-password" required aria-invalid={currentError ? true : undefined} {...form.register("current")} />
          {currentError && <p className="m-0 text-[15px] font-medium text-danger">{currentError}</p>}
        </div>
        <NewPasswordFields email={email} name={name} idPrefix="field-change" />
        {state.error && (
          <p role="alert" className="m-0 text-[15px] font-medium text-danger">
            {state.error}
          </p>
        )}
        <div className="flex flex-col gap-2.5">
          <Button type="submit" loading={pending} icon={KeyRound}>
            Change password
          </Button>
          <Button variant="secondary" disabled={pending} onClick={onClose}>
            Cancel
          </Button>
        </div>
      </form>
      </FormProvider>
    </BottomSheet>
  );
}
