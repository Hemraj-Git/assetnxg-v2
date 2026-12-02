"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { desktopHref } from "@/lib/workspace";
import { FieldSkeleton } from "./field-skeleton";

/** Goes to the desktop page for this field-app address. */
export function ToDesktop({ procurement }: { procurement: boolean }) {
  const router = useRouter();
  const path = usePathname();
  useEffect(() => {
    // Kept (hidden) pages see later addresses too: only field-app ones count.
    if (path === "/mobile" || path.startsWith("/mobile/")) router.replace(desktopHref(path, { procurement }));
  }, [path, procurement, router]);
  return <FieldSkeleton />;
}
