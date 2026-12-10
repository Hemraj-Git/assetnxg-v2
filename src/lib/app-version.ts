// An open tab keeps running the version it was loaded with. After a new
// release its buttons and links can call code the server no longer has, and
// clicks seem to do nothing until a reload (owner, 10-12-2026: "feels hung
// after being idle"). These helpers decide when to offer the reload.

/** How often a visible tab checks, and the least time between two checks. */
export const VERSION_CHECK_EVERY_MS = 10 * 60_000;
export const VERSION_CHECK_GAP_MS = 60_000;

/** True when the live deployment differs from the one this tab loaded.
 *  Unknown on either side (local builds, a failed check) is never "new". */
export function isNewVersion(loaded: string | null | undefined, live: string | null | undefined): boolean {
  return Boolean(loaded && live && loaded !== live);
}

/** An error that comes from running an older version: the server no longer
 *  has the action, or a page's code file is gone. A reload fixes these. */
export function isOldVersionError(error: unknown): boolean {
  const text =
    typeof error === "object" && error && "message" in error
      ? String((error as { message?: unknown }).message ?? "")
      : typeof error === "string"
        ? error
        : "";
  const name = typeof error === "object" && error && "name" in error ? String((error as { name?: unknown }).name ?? "") : "";
  return (
    name === "ChunkLoadError" ||
    name === "UnrecognizedActionError" ||
    /server action .*(not found|was not found)|failed to find server action/i.test(text) ||
    /loading (css )?chunk \S+ failed|failed to fetch dynamically imported module|importing a module script failed/i.test(text)
  );
}
