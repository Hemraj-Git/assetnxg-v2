-- AssetNXG v2 · Reminders and auto check-out at each client's local time
-- (20261212120000_local_time_jobs). "Now" is faked: India (+05:30), Nepal
-- (+05:45) and the UK (summer time and winter).
--
-- Leaves NOTHING behind. "RESULT: n passed, 0 failed" = good.

do $test$
declare
  org_in uuid := gen_random_uuid();   -- Asia/Kolkata
  org_np uuid := gen_random_uuid();   -- Asia/Kathmandu
  org_uk uuid := gen_random_uuid();   -- Europe/London
  room_in uuid; room_np uuid; room_uk uuid;
  log_in uuid; log_np uuid; log_uk uuid;
  t timestamptz;
  n int;
  jobs text;
  report text := ''; passed int := 0; failed int := 0; ok boolean; label text;
begin
  insert into public.organizations (id, name, short_name, slug, time_zone) values
    (org_in, 'Test India', 'TIN', 'zz-tz-in', 'Asia/Kolkata'),
    (org_np, 'Test Nepal', 'TNP', 'zz-tz-np', 'Asia/Kathmandu'),
    (org_uk, 'Test UK', 'TUK', 'zz-tz-uk', 'Europe/London');

  with c as (insert into public.campuses (organization_id, name) values (org_in, 'Main') returning id),
       b as (insert into public.buildings (organization_id, campus_id, name) select org_in, id, 'Block' from c returning id)
  insert into public.rooms (organization_id, building_id, name) select org_in, id, 'Room' from b returning id into room_in;
  with c as (insert into public.campuses (organization_id, name) values (org_np, 'Main') returning id),
       b as (insert into public.buildings (organization_id, campus_id, name) select org_np, id, 'Block' from c returning id)
  insert into public.rooms (organization_id, building_id, name) select org_np, id, 'Room' from b returning id into room_np;
  with c as (insert into public.campuses (organization_id, name) values (org_uk, 'Main') returning id),
       b as (insert into public.buildings (organization_id, campus_id, name) select org_uk, id, 'Block' from c returning id)
  insert into public.rooms (organization_id, building_id, name) select org_uk, id, 'Room' from b returning id into room_uk;

  -- ── Which reminders are due ─────────────────────────────────────────────
  select count(*) into n from private.scheduled_jobs_due(org_in, timestamp '2027-01-10 07:59' at time zone 'Asia/Kolkata');
  ok := n = 0;
  label := 'India 07:59: nothing due yet';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  select string_agg(job, ',' order by job) into jobs from private.scheduled_jobs_due(org_in, timestamp '2027-01-10 08:00' at time zone 'Asia/Kolkata');
  ok := jobs = 'assign-reminders,contracts-expiring,due-today';
  label := 'India 08:00: the three 08:00 reminders (' || coalesce(jobs, '-') || ')';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  select count(*) into n from private.scheduled_jobs_due(org_in, timestamp '2027-01-10 08:30' at time zone 'Asia/Kolkata');
  ok := n = 4;
  label := 'India 08:30: approvals join them (4)';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  select count(*) into n from private.scheduled_jobs_due(org_in, timestamp '2027-01-10 15:00' at time zone 'Asia/Kolkata');
  ok := n = 9;
  label := 'India 15:00 with nothing run yet: all nine catch up';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- Nepal is UTC+05:45: its 08:00 is 02:15 UTC, a quarter-hour the scheduler runs at.
  t := timestamp '2027-01-10 08:00' at time zone 'Asia/Kathmandu';
  select count(*) into n from private.scheduled_jobs_due(org_np, t);
  ok := n = 3 and to_char(t at time zone 'UTC', 'HH24:MI') = '02:15'
        and (select count(*) from private.scheduled_jobs_due(org_np, t - interval '1 minute')) = 0;
  label := 'Nepal (+05:45): due at its own 08:00 (02:15 UTC), not a minute before';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- The UK: 08:00 is 07:00 UTC in summer and 08:00 UTC in winter.
  ok := (select count(*) from private.scheduled_jobs_due(org_uk, timestamptz '2027-07-10 07:00+00')) = 3
        and (select count(*) from private.scheduled_jobs_due(org_uk, timestamptz '2027-07-10 06:59+00')) = 0
        and (select count(*) from private.scheduled_jobs_due(org_uk, timestamptz '2027-01-10 07:59+00')) = 0
        and (select count(*) from private.scheduled_jobs_due(org_uk, timestamptz '2027-01-10 08:00+00')) = 3;
  label := 'UK: 08:00 local in summer (07:00 UTC) and in winter (08:00 UTC)';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- ── Running them ────────────────────────────────────────────────────────
  t := timestamp '2027-01-10 09:10' at time zone 'Asia/Kolkata';
  n := private.run_scheduled_jobs(t, org_in);
  ok := n = 9
        and (select count(*) from private.scheduled_job_runs where organization_id = org_in and local_date = date '2027-01-10' and result is not null) = 9
        and (select count(*) from private.scheduled_job_runs where organization_id in (org_np, org_uk)) = 0;
  label := 'the scheduler runs all nine for that client, logs each, touches no other client';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  n := private.run_scheduled_jobs(t + interval '15 minutes', org_in);
  ok := n = 0 and (select count(*) from private.scheduled_jobs_due(org_in, t + interval '6 hours')) = 0;
  label := 'never twice on the same local day';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  ok := (select count(*) from private.scheduled_jobs_due(org_in, timestamp '2027-01-11 07:59' at time zone 'Asia/Kolkata')) = 0
        and (select count(*) from private.scheduled_jobs_due(org_in, timestamp '2027-01-11 08:00' at time zone 'Asia/Kolkata')) = 3;
  label := 'the next local day they are due again from 08:00';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- Nepal at 23:30 local on the 10th is still the 10th there (17:45 UTC).
  t := timestamp '2027-01-10 23:30' at time zone 'Asia/Kathmandu';
  perform private.run_scheduled_jobs(t, org_np);
  ok := (select count(*) from private.scheduled_job_runs where organization_id = org_np and local_date = date '2027-01-10') = 9
        and (select count(*) from private.scheduled_jobs_due(org_np, timestamp '2027-01-11 00:10' at time zone 'Asia/Kathmandu')) = 0;
  label := 'a late catch-up is logged on that client''s own date; after its midnight nothing until 08:00';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- ── Auto check-out ──────────────────────────────────────────────────────
  insert into public.room_access_logs (organization_id, code, room_id, user_name, purpose, checked_in_at) values
    (org_in, 'AL-TZ-IN', room_in, 'Visitor', 'Lecture', timestamp '2027-01-10 10:00' at time zone 'Asia/Kolkata')
    returning id into log_in;
  insert into public.room_access_logs (organization_id, code, room_id, user_name, purpose, checked_in_at) values
    (org_np, 'AL-TZ-NP', room_np, 'Visitor', 'Lecture', timestamp '2027-01-10 22:00' at time zone 'Asia/Kathmandu')
    returning id into log_np;
  insert into public.room_access_logs (organization_id, code, room_id, user_name, purpose, checked_in_at) values
    (org_uk, 'AL-TZ-UK', room_uk, 'Visitor', 'Lecture', timestamp '2027-07-10 18:00' at time zone 'Europe/London')
    returning id into log_uk;

  n := private.run_auto_checkouts(org_in, timestamp '2027-01-10 23:50' at time zone 'Asia/Kolkata');
  ok := n = 0 and (select checked_out_at is null from public.room_access_logs where id = log_in);
  label := 'India 23:50 the same day: still checked in';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  n := private.run_auto_checkouts(org_in, timestamp '2027-01-11 00:05' at time zone 'Asia/Kolkata');
  ok := n = 1 and (select forced and note like 'Checked out automatically%'
                          and checked_out_at = timestamp '2027-01-10 23:59:59' at time zone 'Asia/Kolkata'
                   from public.room_access_logs where id = log_in)
        and (select checked_out_at is null from public.room_access_logs where id = log_np)
        and (select checked_out_at is null from public.room_access_logs where id = log_uk);
  label := 'India after local midnight: checked out as of 23:59:59 that day; other clients untouched';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- 18:10 UTC on the 10th is 23:55 in Nepal; 18:20 UTC is 00:05 on the 11th.
  n := private.run_auto_checkouts(org_np, timestamptz '2027-01-10 18:10+00');
  ok := n = 0;
  n := private.run_auto_checkouts(org_np, timestamptz '2027-01-10 18:20+00');
  ok := ok and n = 1 and (select checked_out_at = timestamp '2027-01-10 23:59:59' at time zone 'Asia/Kathmandu'
                          from public.room_access_logs where id = log_np);
  label := 'Nepal (+05:45): out only after its own midnight, as of 23:59:59 local';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- 22:30 UTC on 10 July is 23:30 in London (summer time); 23:30 UTC is 00:30 on the 11th.
  n := private.run_auto_checkouts(org_uk, timestamptz '2027-07-10 22:30+00');
  ok := n = 0;
  n := private.run_auto_checkouts(org_uk, timestamptz '2027-07-10 23:30+00');
  ok := ok and n = 1 and (select checked_out_at = timestamptz '2027-07-10 22:59:59+00'
                          from public.room_access_logs where id = log_uk);
  label := 'UK in summer time: out after local midnight, as of 23:59:59 BST (22:59:59 UTC)';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- ── Bookings complete in local time ─────────────────────────────────────
  alter table public.reservations disable trigger reservations_before_write;
  insert into public.reservations (organization_id, code, room_id, booked_on, slot_hour, purpose, status)
  values (org_in, 'RSV-TZ-1', room_in, date '2027-01-10', 9, 'Lecture', 'confirmed');
  alter table public.reservations enable trigger reservations_before_write;
  perform private.run_auto_checkouts(org_in, timestamp '2027-01-10 08:30' at time zone 'Asia/Kolkata');
  ok := (select status from public.reservations where code = 'RSV-TZ-1') = 'confirmed';
  perform private.run_auto_checkouts(org_in, timestamp '2027-01-10 09:05' at time zone 'Asia/Kolkata');
  ok := ok and (select status from public.reservations where code = 'RSV-TZ-1') = 'completed';
  label := 'a 09:00 booking stays Confirmed at 08:30 local, Completed once 09:00 local has come';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  -- ── Locked away ─────────────────────────────────────────────────────────
  ok := not has_function_privilege('authenticated', 'private.run_scheduled_jobs(timestamptz, uuid)', 'execute')
        and not has_function_privilege('authenticated', 'private.scheduled_jobs_due(uuid, timestamptz)', 'execute')
        and not has_function_privilege('authenticated', 'private.run_auto_checkouts(uuid, timestamptz)', 'execute')
        and not has_function_privilege('authenticated', 'private.remind_payments(uuid)', 'execute')
        and not has_function_privilege('authenticated', 'private.remind_payments()', 'execute')
        and not has_table_privilege('authenticated', 'private.scheduled_job_runs', 'select');
  label := 'only the scheduler runs them; signed-in people can''t read the run log';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  ok := (select count(*) from cron.job where jobname = 'scheduled-jobs' and schedule = '*/15 * * * *' and active) = 1
        and not exists (select 1 from cron.job where jobname in ('approval-reminders', 'asset-registration-reminders',
          'assign-reminders', 'auto-checkout', 'contracts-expiring', 'delivery-reminders', 'due-today',
          'evaluation-reminders', 'outside-repairs-overdue', 'payment-reminders'));
  label := 'one job every 15 minutes replaces the ten fixed-time ones';
  report := report || case when ok then 'PASS ' else 'FAIL ' end || label || E'\n'; if ok then passed := passed + 1; else failed := failed + 1; end if;

  raise exception E'\n%RESULT: % passed, % failed', report, passed, failed;
end;
$test$;
