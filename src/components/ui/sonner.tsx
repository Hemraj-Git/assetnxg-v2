"use client";

import { useEffect, useState, type CSSProperties } from "react";
import { CircleAlert, CircleCheck, Info, LoaderCircle, TriangleAlert } from "lucide-react";
import { Toaster as Sonner, type ToasterProps } from "sonner";

// shadcn/ui's Sonner, on our tokens (light and dark follow the page's "dark"
// class, set by the theme boot script and the account menu). Desk and
// console only; the phone app keeps its own toast (components/field).

/** Follows the "dark" class on <html>, so Sonner's own parts match. */
function usePageTheme(): "light" | "dark" {
  const [theme, setTheme] = useState<"light" | "dark">("light");
  useEffect(() => {
    const root = document.documentElement;
    const read = () => setTheme(root.classList.contains("dark") ? "dark" : "light");
    read();
    const observer = new MutationObserver(read);
    observer.observe(root, { attributes: true, attributeFilter: ["class"] });
    return () => observer.disconnect();
  }, []);
  return theme;
}

export function Toaster(props: ToasterProps) {
  const theme = usePageTheme();
  return (
    <Sonner
      theme={theme}
      position="bottom-right"
      richColors
      closeButton
      className="toaster group"
      icons={{
        success: <CircleCheck className="size-4" aria-hidden />,
        error: <CircleAlert className="size-4" aria-hidden />,
        warning: <TriangleAlert className="size-4" aria-hidden />,
        info: <Info className="size-4" aria-hidden />,
        loading: <LoaderCircle className="size-4 animate-spin" aria-hidden />,
      }}
      style={
        {
          "--normal-bg": "var(--color-raised)",
          "--normal-text": "var(--color-text)",
          "--normal-border": "var(--color-border)",
          "--success-bg": "var(--color-success-tint)",
          "--success-text": "var(--color-success-ink)",
          "--success-border": "color-mix(in srgb, var(--color-success) 40%, transparent)",
          "--error-bg": "var(--color-danger-tint)",
          "--error-text": "var(--color-danger-ink)",
          "--error-border": "color-mix(in srgb, var(--color-danger) 40%, transparent)",
          "--warning-bg": "var(--color-warning-tint)",
          "--warning-text": "var(--color-warning-ink)",
          "--warning-border": "color-mix(in srgb, var(--color-warning) 40%, transparent)",
          "--info-bg": "var(--color-info-tint)",
          "--info-text": "var(--color-info-ink)",
          "--info-border": "color-mix(in srgb, var(--color-info) 40%, transparent)",
          "--border-radius": "var(--radius-md)",
          zIndex: "var(--z-toast)",
        } as CSSProperties
      }
      toastOptions={{
        classNames: {
          toast: "font-sans text-small shadow-[var(--shadow-2)]",
          title: "font-medium",
          description: "text-text-2",
        },
      }}
      {...props}
    />
  );
}
