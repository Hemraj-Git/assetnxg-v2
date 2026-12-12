"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { FormProvider } from "react-hook-form";
import { FormCheckList, FormCombobox, FormRootError, FormSelect, FormText } from "@/components/form/fields";
import { useZodForm } from "@/components/form/use-zod-form";
import { AccountDetailsDialog } from "@/components/ui/account-details-dialog";
import { Button } from "@/components/ui/button";
import { ALL_MODULES, MODULE_INFO } from "@/lib/modules";
import { newClientSchema, type NewClientValues } from "@/lib/schemas/console";
import { createOrganization, type CreateResult } from "../actions";
import type { ConsoleChoices } from "../options";

export function NewClientForm({ choices }: { choices: ConsoleChoices }) {
  const router = useRouter();
  const form = useZodForm<NewClientValues>(newClientSchema, {
    name: "",
    shortName: "",
    slug: "",
    timeZone: "Asia/Kolkata",
    currency: "INR",
    locale: "en-IN",
    modules: [...ALL_MODULES],
    adminEmail: "",
  });
  const [pending, start] = useTransition();
  const [result, setResult] = useState<CreateResult | null>(null);
  const next = result?.next;
  const submit = form.handleSubmit((v) =>
    start(async () => {
      // Created without new sign-in details to show: the action opens the client.
      const r = await createOrganization(v);
      if (r?.error) form.setError("root.server", { message: r.error });
      else setResult(r ?? null);
    }),
  );

  return (
    <FormProvider {...form}>
      <form onSubmit={submit} className="flex max-w-3xl flex-col gap-6" noValidate>
        <FormRootError />
        {/* The first Admin's new sign-in details, once; Done goes on to the client. */}
        {result?.account && next && <AccountDetailsDialog account={result.account} onClose={() => router.push(next)} />}

        <section className="flex flex-col gap-4 rounded-md border border-border bg-surface p-6">
          <h2 className="text-card-title">Client</h2>
          <div className="grid gap-4 sm:grid-cols-[1fr_200px]">
            <FormText label="Name" name="name" required placeholder="School of Maritime Studies" />
            <FormText label="Short name" name="shortName" required placeholder="SoMS" help="Shown where space is tight." />
          </div>
          <FormText
            label="Portal address"
            name="slug"
            required
            placeholder="soms"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            suffix=".assetnxg.app"
            help="Lower-case letters, digits and hyphens. It can't be changed later."
          />
          <div className="grid gap-4 sm:grid-cols-3">
            <FormCombobox label="Time zone" name="timeZone" options={choices.timeZones} searchPlaceholder="Type a city, region or country" />
            <FormCombobox label="Currency" name="currency" options={choices.currencies} searchPlaceholder="Type a currency or code" />
            <FormSelect label="Language and formats" name="locale" options={choices.locales} help="How amounts are written. Dates stay DD-MM-YYYY." />
          </div>
        </section>

        <section className="flex flex-col gap-4 rounded-md border border-border bg-surface p-6">
          <FormCheckList
            name="modules"
            boxed
            legend={
              <span className="flex flex-col gap-1">
                <span className="text-card-title">Modules</span>
                <span className="text-small font-normal text-text-2">
                  Always included: dashboard, locations, categories, assets, documents, vendors, people, QR codes and reports.
                </span>
              </span>
            }
            options={ALL_MODULES.map((m) => ({ value: m, label: MODULE_INFO[m].label, description: MODULE_INFO[m].description }))}
          />
        </section>

        <section className="flex flex-col gap-4 rounded-md border border-border bg-surface p-6">
          <h2 className="text-card-title">First Admin</h2>
          <FormText
            label="Email"
            name="adminEmail"
            type="email"
            optional
            autoComplete="off"
            help="We email an invite to set a password. If they already have an AssetNXG account, they get access straight away."
          />
        </section>

        <div className="flex gap-2">
          <Button type="submit" size="lg" loading={pending}>
            Create client
          </Button>
        </div>
      </form>
    </FormProvider>
  );
}
