import "server-only";

/**
 * A new number each time a server page renders. Pages whose list lives in
 * the browser (TanStack Query) pass it down: a save ends with refresh(), the
 * page renders again, the number changes, and the list reloads
 * (useListData). Changing on every render is the point, so it lives here
 * rather than as Date.now() in the component.
 */
export function renderStamp(): number {
  return Date.now();
}
