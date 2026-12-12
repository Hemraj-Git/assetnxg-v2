import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { FreshOnVisit } from "@/components/fresh-on-visit";
import { PageBody, PageHeader } from "@/components/shell/page-header";
import { consoleChoices } from "../options";
import { NewClientForm } from "./new-client-form";

export const metadata: Metadata = { title: "New client" };

export default function NewClientPage() {
  return (
    <PageBody>
      <p className="text-small">
        <Link href="/console">← Clients</Link>
      </p>
      <PageHeader
        title="New client"
        description="The client gets its own portal at its address straight away. You can change everything except the address later."
      />
      <FreshOnVisit>
        <Suspense fallback={<div className="h-96 animate-pulse rounded-md bg-skel" />}>
          <NewClientFormNow />
        </Suspense>
      </FreshOnVisit>
    </PageBody>
  );
}

// The lists show each zone's offset today, so they are made per request.
async function NewClientFormNow() {
  await connection();
  return <NewClientForm choices={consoleChoices()} />;
}
