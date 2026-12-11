import "server-only";

import type { createClient } from "@/lib/supabase/server";
import { loadPeopleAndDepartments } from "./data";

/** Everyone on the staff, the departments and designations; the browser
 *  searches, sorts and pages. Support logins are left out by the loader. */
export type PeopleList = Awaited<ReturnType<typeof loadPeopleAndDepartments>>;

export function loadPeopleList(supabase: Awaited<ReturnType<typeof createClient>>, orgId: string, me: string, timeZone: string): Promise<PeopleList> {
  return loadPeopleAndDepartments(supabase, orgId, me, timeZone);
}
