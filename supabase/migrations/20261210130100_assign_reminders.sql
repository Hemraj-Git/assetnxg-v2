-- Remind Admins to assign inspections and preventive jobs before they are
-- due (owner, 09-12-2026): every morning at 8:00 AM IST, each Admin gets one
-- notice per kind listing the scheduled work with no one assigned that is due
-- within the next 7 days or already overdue. It repeats daily until someone
-- is assigned. Support logins and other roles are never told.

create or replace function private.remind_unassigned()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  admin uuid;
  n integer := 0;
begin
  for r in
    with work as (
      select i.organization_id as org, 'inspection'::text as kind, i.id, i.code as num,
             coalesce(a.name, i.title) as what, i.due_on
      from public.inspections i
      left join public.assets a on a.id = i.asset_id
      where i.status = 'scheduled' and i.assigned_to is null
        and i.due_on <= private.org_today(i.organization_id) + 7
        and private.org_has_module(i.organization_id, 'inspections')
      union all
      select w.organization_id, 'pm', w.id, w.code, coalesce(a.name, w.title), w.due_on
      from public.work_orders w
      left join public.assets a on a.id = w.asset_id
      where w.kind = 'preventive' and w.status = 'scheduled' and w.assigned_to is null
        and w.due_on <= private.org_today(w.organization_id) + 7
        and private.org_has_module(w.organization_id, 'maintenance')
    )
    select x.org, x.kind, count(*)::int as total,
           count(*) filter (where x.due_on < private.org_today(x.org))::int as overdue,
           max(x.due_on) as last_due,
           string_agg(x.what || ' · due ' || to_char(x.due_on, 'DD-MM-YYYY'), '; ' order by x.due_on, x.what) as items,
           (array_agg(x.id order by x.due_on))[1] as one_id,
           (array_agg(x.num order by x.due_on))[1] as one_num
    from work x
    join public.organizations o on o.id = x.org and o.status = 'active'
    group by x.org, x.kind
  loop
    for admin in select * from private.org_admin_ids(r.org) loop
      -- Once a day per kind: the same check as "Due today".
      continue when exists (
        select 1 from public.notifications y
        where y.user_id = admin and y.organization_id = r.org and y.type = 'needs_assignee'
          and y.ref_table in (
            case when r.kind = 'inspection' then 'inspections' else 'work_orders' end,
            case when r.kind = 'inspection' then 'inspections_unassigned' else 'preventive_unassigned' end)
          and y.created_at >= (private.org_today(r.org)::timestamp at time zone private.org_time_zone(r.org))
      );
      perform private.notify(
        r.org, admin, 'needs_assignee',
        case when r.kind = 'inspection' then 'No inspector yet: ' else 'No one assigned yet: ' end
          || r.total || ' '
          || case when r.kind = 'inspection' then (case when r.total = 1 then 'inspection' else 'inspections' end)
                  else (case when r.total = 1 then 'preventive job' else 'preventive jobs' end) end
          || ' due by ' || to_char(r.last_due, 'DD-MM-YYYY')
          || case when r.overdue > 0 then ' (' || r.overdue || ' overdue)' else '' end,
        left(r.items, 300),
        case when r.total = 1 then (case when r.kind = 'inspection' then 'inspections' else 'work_orders' end)
             else (case when r.kind = 'inspection' then 'inspections_unassigned' else 'preventive_unassigned' end) end,
        case when r.total = 1 then r.one_id end,
        case when r.total = 1 then r.one_num end
      );
      n := n + 1;
    end loop;
  end loop;
  return n;
end;
$$;

revoke execute on function private.remind_unassigned() from public, anon, authenticated;

select cron.schedule('assign-reminders', '30 2 * * *', $$select private.remind_unassigned()$$);
