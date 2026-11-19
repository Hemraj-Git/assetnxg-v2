"use client";

import { useRouter } from "next/navigation";
import { OfflineBanner } from "@/components/field";
import { useOnline } from "@/components/field/use-device";

/** "No connection" while offline; nothing is queued on the phone. */
export function OnlineBanner() {
  const online = useOnline();
  const router = useRouter();
  return online ? null : <OfflineBanner onRetry={() => router.refresh()} />;
}
