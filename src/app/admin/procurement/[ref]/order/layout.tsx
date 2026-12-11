import type { ReactNode } from "react";
import { FreshOnVisit } from "@/components/fresh-on-visit";

// The form on this page starts again each time the page is opened by a link
// or a button (Next.js keeps recent pages alive, form and all: the second
// quotation opened filled in with the first one's values, 11-12-2026). The
// browser's Back and Forward still bring back what was typed.
export default function FreshFormLayout({ children }: { children: ReactNode }) {
  return <FreshOnVisit>{children}</FreshOnVisit>;
}
