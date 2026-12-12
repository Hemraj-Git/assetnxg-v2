"use client";

import { useActionState, useState, useTransition } from "react";
import { BellRing, KeyRound, LifeBuoy, LogOut, Monitor, Moon, Smartphone, Sun, Volume2 } from "lucide-react";
import { signOut } from "@/app/(auth)/sign-in/actions";
import { clearQueryCache } from "@/components/query-provider";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Captcha, useCaptchaGate } from "@/components/ui/captcha";
import { NewPasswordFields } from "@/components/ui/new-password-fields";
import { PasswordInput } from "@/components/ui/password-input";
import { changePassword, type PasswordState } from "@/lib/account-actions";
import { changePasswordSchema, type ChangePasswordValues } from "@/lib/schemas/auth";
import { FormProvider } from "react-hook-form";
import { useNativeZodForm } from "@/components/form/use-native-zod-form";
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
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { ThemePreference } from "@/lib/theme";
import { switchWorkspace } from "@/lib/workspace-actions";
import { AboutDialog, type AboutInfo } from "./about-dialog";
import { Avatar } from "./avatar";
import { usePushAlerts } from "./use-push";
import { useSoundPreference } from "./use-sound";
import { useTheme } from "./use-theme";

export type AccountSummary = {
  name: string;
  email: string | null;
  roleLabel: string;
  orgName: string;
};

// Canvas · Header menus › Avatar menu. Help and About moved here from v1's
// sidebar card ("A product of HMS Digital Solutions / Contact for Support").
export function AccountMenu({ account, about, canSwitch = false }: { account: AccountSummary; /** Licence and support (Help and About); null in the console. */ about?: AboutInfo | null; /** Has Mobile too. */ canSwitch?: boolean }) {
  const { preference, setTheme } = useTheme();
  const [soundOn, setSoundOn] = useSoundPreference();
  const push = usePushAlerts();
  const [aboutOpen, setAboutOpen] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [signingOut, startSignOut] = useTransition();
  const [switching, startSwitch] = useTransition();

  return (
    <>
      {/* Not modal, so opening Help and About from it doesn't fight over focus. */}
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          {/* Who is signed in, in the header (owner, 09-12-2026): the name
              and email beside the avatar on wide screens, the avatar alone
              on smaller ones. */}
          <Button
            variant="ghost"
            className="h-10 w-9 gap-2.5 px-0 lg:w-auto lg:max-w-64 lg:px-2"
            aria-label={`Account menu for ${account.name}`}
            title={[account.name, account.email].filter(Boolean).join(" · ")}
          >
            <Avatar name={account.name} />
            <span className="hidden min-w-0 flex-col items-start text-left lg:flex">
              <span className="w-full truncate text-[13px] leading-[18px] font-medium text-text">{account.name}</span>
              {account.email && account.email !== account.name && (
                <span className="w-full truncate text-xs leading-4 font-normal text-text-3">{account.email}</span>
              )}
            </span>
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" sideOffset={6} className="w-72">
          <div className="flex items-center gap-3 px-2 py-2">
            <Avatar name={account.name} size="lg" />
            <div className="flex min-w-0 flex-col">
              <span className="truncate text-[13.5px] font-semibold">{account.name}</span>
              {account.email && (
                <span className="truncate text-caption font-normal text-text-3">{account.email}</span>
              )}
              <span className="truncate text-caption font-normal text-text-3">
                {account.roleLabel} · {account.orgName}
              </span>
            </div>
          </div>
          <DropdownMenuSeparator />
          {canSwitch && (
            <>
              <DropdownMenuItem disabled={switching} onSelect={() => startSwitch(() => switchWorkspace("mobile"))}>
                <Smartphone aria-hidden /> Switch to Mobile
              </DropdownMenuItem>
              <DropdownMenuSeparator />
            </>
          )}

          <DropdownMenuLabel>Theme</DropdownMenuLabel>
          <DropdownMenuRadioGroup
            value={preference}
            onValueChange={(v) => setTheme(v as ThemePreference)}
          >
            <DropdownMenuRadioItem value="light">
              <Sun aria-hidden /> Light
            </DropdownMenuRadioItem>
            <DropdownMenuRadioItem value="dark">
              <Moon aria-hidden /> Dark
            </DropdownMenuRadioItem>
            <DropdownMenuRadioItem value="system">
              <Monitor aria-hidden /> Same as this device
            </DropdownMenuRadioItem>
          </DropdownMenuRadioGroup>
          <DropdownMenuSeparator />

          <DropdownMenuCheckboxItem
            checked={soundOn}
            onCheckedChange={(on) => setSoundOn(on === true)}
            onSelect={(e) => e.preventDefault()}
            className="min-h-8 gap-2.5 rounded-xs py-1.5 pr-8 pl-2 text-[13.5px]"
          >
            <Volume2 aria-hidden className="text-text-3" /> Sound for new alerts
          </DropdownMenuCheckboxItem>
          {push.state !== "unsupported" && (
            <DropdownMenuCheckboxItem
              checked={push.state === "on"}
              disabled={push.state === "busy" || push.state === "blocked"}
              onCheckedChange={() => push.toggle()}
              onSelect={(e) => e.preventDefault()}
              className="min-h-8 gap-2.5 rounded-xs py-1.5 pr-8 pl-2 text-[13.5px]"
            >
              <BellRing aria-hidden className="text-text-3" />
              <span className="flex flex-col">
                Pop-up alerts on this device
                {(push.error || push.state === "blocked") && (
                  <span className="text-caption text-danger-ink">
                    {push.error ?? "Blocked in this browser's site settings."}
                  </span>
                )}
              </span>
            </DropdownMenuCheckboxItem>
          )}
          <DropdownMenuSeparator />

          <DropdownMenuItem onSelect={() => setPasswordOpen(true)}>
            <KeyRound aria-hidden /> Change password
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setAboutOpen(true)}>
            <LifeBuoy aria-hidden /> Help and About
          </DropdownMenuItem>
          <DropdownMenuSeparator />

          <DropdownMenuItem
            variant="destructive"
            disabled={signingOut}
            onSelect={(e) => {
              e.preventDefault();
              // Nothing kept in the browser outlives the session.
              clearQueryCache();
              startSignOut(() => signOut());
            }}
          >
            <LogOut aria-hidden /> {signingOut ? "Signing out…" : "Sign out"}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <AboutDialog open={aboutOpen} onOpenChange={setAboutOpen} info={about ?? null} />
      {/* Mounted only while open, so it starts empty every time. */}
      {passwordOpen && <ChangePasswordDialog account={account} onClose={() => setPasswordOpen(false)} />}
    </>
  );
}

const passwordInitial: PasswordState = { error: null, success: null };

function ChangePasswordDialog({ account, onClose }: { account: AccountSummary; onClose: () => void }) {
  const [state, action, pending] = useActionState(changePassword, passwordInitial);
  const gate = useCaptchaGate();
  // React Hook Form checks the fields before the post (src/lib/schemas/auth.ts).
  const { form, guard } = useNativeZodForm<ChangePasswordValues>(changePasswordSchema({ email: account.email, name: account.name }), { current: "", password: "", confirm: "" }, { answer: state, after: () => ({ current: "", password: "", confirm: "" }) });
  const currentError = form.formState.errors.current?.message;

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-card-title">Change password</DialogTitle>
          <DialogDescription>For {account.email ?? account.name}.</DialogDescription>
        </DialogHeader>

        {state.success ? (
          <>
            <Alert tone="success" title={state.success} />
            <DialogFooter>
              <Button onClick={onClose}>Done</Button>
            </DialogFooter>
          </>
        ) : (
          <FormProvider {...form}>
          <form
            action={action}
            onSubmit={(e) => {
              if (guard(e)) gate.onSubmit(e);
            }}
            className="flex flex-col gap-5"
            noValidate
          >
            {state.error && <Alert tone="danger" title={state.error} />}
            <div className="flex flex-col gap-1.5">
              <label htmlFor="current-password" className="text-[13px] leading-[18px] font-medium">
                Current password
              </label>
              <PasswordInput id="current-password" autoComplete="current-password" required aria-invalid={currentError ? true : undefined} {...form.register("current")} />
              {currentError && <p className="text-xs leading-4 font-medium text-danger dark:text-danger-ink">{currentError}</p>}
            </div>
            <NewPasswordFields email={account.email} name={account.name} idPrefix="change" />
            <Captcha action="change_password" resetKey={state} onReady={gate.onReady} waiting={gate.waiting} />
            <DialogFooter>
              {/* Cancel left, action right (canvas rule). */}
              <Button type="button" variant="secondary" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" loading={pending || gate.waiting}>
                Change password
              </Button>
            </DialogFooter>
          </form>
          </FormProvider>
        )}
      </DialogContent>
    </Dialog>
  );
}

