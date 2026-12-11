"use client";

import { queryOptions } from "@tanstack/react-query";
import { PageHeader } from "@/components/shell/page-header";
import { PageSkeleton } from "@/components/shell/page-skeleton";
import { ErrorFallback } from "@/components/ui/error-fallback";
import { departmentTree } from "@/lib/departments";
import { getJson } from "@/lib/query/fetch-json";
import { qk } from "@/lib/query/keys";
import { useListData } from "@/lib/query/use-list-data";
import type { RoleGroup } from "@/lib/roles";
import { applyTableParams, parseTableParams } from "@/lib/table-params";
import { useUrlQuery } from "@/lib/use-url-query";
import type { PeopleList as PeopleData } from "./list-server";
import { PeopleTabs } from "./people-tabs";
import { PEOPLE_TABLE, personSearchText, personSortValue } from "./people-table";
import { PeopleView } from "./people-view";

const peopleQuery = (orgId: string) =>
  queryOptions({ queryKey: qk.list(orgId, "people"), queryFn: ({ signal }) => getJson<PeopleData>("/api/q/people", signal) });

/** People (02 People), kept in the browser (TanStack Query). */
export function PeopleList({ orgId, roleGroups, timeZone, renderedAt }: { orgId: string; roleGroups: RoleGroup[]; timeZone: string; renderedAt: number }) {
  const { data, error, refetch } = useListData(peopleQuery(orgId), renderedAt);
  const query = useUrlQuery();
  if (error && !data) return <ErrorFallback error={error} retry={() => void refetch()} />;
  if (!data) return <PageSkeleton />;

  const { people, departments, designations } = data;
  const params = parseTableParams(query, PEOPLE_TABLE);
  const result = applyTableParams(people, params, { searchText: personSearchText, sortValue: personSortValue });
  const pending = people.filter((p) => p.pending).length;

  return (
    <>
      <PageHeader
        title="People & departments"
        description={`${people.length} ${people.length === 1 ? "person" : "people"}${pending ? `, ${pending} not signed in yet` : ""}`}
      />
      <PeopleTabs active="people" />
      <PeopleView
        rows={result.rows}
        total={result.total}
        params={{ ...params, page: result.page }}
        everyone={people.length}
        departments={departmentTree(departments).map((d) => ({ id: d.id, path: d.path, headUserId: d.headUserId, headName: d.headName }))}
        designations={designations.map((d) => ({ id: d.id, name: d.name }))}
        roleGroups={roleGroups}
        timeZone={timeZone}
        staff={people
          .map((p) => ({ userId: p.userId, name: p.name, email: p.email }))
          .sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }))}
        hasDirector={people.some((p) => p.roles.includes("director"))}
        inBrowser
      />
    </>
  );
}
