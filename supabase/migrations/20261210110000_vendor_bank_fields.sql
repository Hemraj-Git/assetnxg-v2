-- A vendor's bank details as separate fields (owner, 10-12-2026): account
-- name, bank, branch, account number, IFSC, account type and UPI ID. The
-- free text from before stays in `details` as an earlier note until an
-- Admin clears it. Who reads them doesn't change (Admins and the payment
-- roles); only Admins write them, through set_vendor_bank_account().

alter table public.vendor_bank_details
  drop constraint vendor_bank_details_details_check,
  alter column details drop not null,
  add column account_name text,
  add column bank_name text,
  add column branch text,
  add column account_number text,
  add column ifsc text,
  add column account_type text,
  add column upi_id text,
  add constraint vendor_bank_details_details_check check (details is null or length(trim(details)) between 1 and 500),
  add constraint vendor_bank_details_account_name_check check (account_name is null or length(trim(account_name)) between 1 and 120),
  add constraint vendor_bank_details_bank_name_check check (bank_name is null or length(trim(bank_name)) between 1 and 120),
  add constraint vendor_bank_details_branch_check check (branch is null or length(trim(branch)) between 1 and 120),
  add constraint vendor_bank_details_account_number_check check (account_number is null or account_number ~ '^[0-9]{6,20}$'),
  add constraint vendor_bank_details_ifsc_check check (ifsc is null or ifsc ~ '^[A-Z]{4}0[A-Z0-9]{6}$'),
  add constraint vendor_bank_details_account_type_check check (account_type is null or account_type in ('savings', 'current', 'overdraft', 'cash_credit')),
  add constraint vendor_bank_details_upi_check check (upi_id is null or upi_id ~ '^[A-Za-z0-9._-]{2,256}@[A-Za-z]{2,64}$'),
  -- An account needs its name, number and IFSC together.
  add constraint vendor_bank_details_account_whole check (
    (account_name is null and account_number is null and ifsc is null and bank_name is null and branch is null and account_type is null)
    or (account_name is not null and account_number is not null and ifsc is not null)
  ),
  add constraint vendor_bank_details_something check (details is not null or account_number is not null or upi_id is not null);

comment on table public.vendor_bank_details is 'A vendor''s bank details, read only by the payment roles and Admins. Owner, 01-12-2026; separate fields 10-12-2026 (details = the earlier free text).';

-- Admins keep the vendor list, so they set them. Everything empty removes
-- the row. set_vendor_bank_details (one text) stays for a tab still running
-- the version before; it now only sets the earlier note.
create function public.set_vendor_bank_account(
  p_org uuid,
  p_vendor uuid,
  p_account_name text,
  p_bank_name text,
  p_branch text,
  p_account_number text,
  p_ifsc text,
  p_account_type text,
  p_upi_id text,
  p_note text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text := nullif(trim(coalesce(p_account_name, '')), '');
  v_bank text := nullif(trim(coalesce(p_bank_name, '')), '');
  v_branch text := nullif(trim(coalesce(p_branch, '')), '');
  v_number text := nullif(regexp_replace(coalesce(p_account_number, ''), '[\s-]', '', 'g'), '');
  v_ifsc text := nullif(upper(regexp_replace(coalesce(p_ifsc, ''), '\s', '', 'g')), '');
  v_type text := nullif(trim(coalesce(p_account_type, '')), '');
  v_upi text := nullif(trim(coalesce(p_upi_id, '')), '');
  v_note text := nullif(trim(coalesce(p_note, '')), '');
begin
  if not private.has_role(p_org, 'admin') then
    raise exception 'Only an Admin changes a vendor''s bank details.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.vendors v where v.id = p_vendor and v.organization_id = p_org) then
    raise exception 'That vendor no longer exists.' using errcode = '22023';
  end if;
  if v_number is not null and v_number !~ '^[0-9]{6,20}$' then
    raise exception 'An account number is 6 to 20 digits.' using errcode = '22023';
  end if;
  if v_ifsc is not null and v_ifsc !~ '^[A-Z]{4}0[A-Z0-9]{6}$' then
    raise exception 'An IFSC is 11 characters: 4 letters, 0, then 6 letters or digits.' using errcode = '22023';
  end if;
  if v_type is not null and v_type not in ('savings', 'current', 'overdraft', 'cash_credit') then
    raise exception 'Choose the account type from the list.' using errcode = '22023';
  end if;
  if v_upi is not null and v_upi !~ '^[A-Za-z0-9._-]{2,256}@[A-Za-z]{2,64}$' then
    raise exception 'A UPI ID looks like name@bank.' using errcode = '22023';
  end if;
  if (v_name is not null or v_bank is not null or v_branch is not null or v_number is not null or v_ifsc is not null or v_type is not null)
     and (v_name is null or v_number is null or v_ifsc is null) then
    raise exception 'Enter the account name, number and IFSC together.' using errcode = '22023';
  end if;
  if length(coalesce(v_name, '')) > 120 or length(coalesce(v_bank, '')) > 120 or length(coalesce(v_branch, '')) > 120 then
    raise exception 'Keep the names under 120 characters.' using errcode = '22023';
  end if;
  if length(coalesce(v_note, '')) > 500 then
    raise exception 'Keep the note under 500 characters.' using errcode = '22023';
  end if;

  if v_number is null and v_upi is null and v_note is null then
    delete from public.vendor_bank_details where vendor_id = p_vendor;
  else
    insert into public.vendor_bank_details (organization_id, vendor_id, details, account_name, bank_name, branch, account_number, ifsc, account_type, upi_id)
    values (p_org, p_vendor, v_note, v_name, v_bank, v_branch, v_number, v_ifsc, v_type, v_upi)
    on conflict (vendor_id) do update set
      details = excluded.details,
      account_name = excluded.account_name,
      bank_name = excluded.bank_name,
      branch = excluded.branch,
      account_number = excluded.account_number,
      ifsc = excluded.ifsc,
      account_type = excluded.account_type,
      upi_id = excluded.upi_id,
      updated_at = now()
    where (public.vendor_bank_details.details, public.vendor_bank_details.account_name, public.vendor_bank_details.bank_name,
           public.vendor_bank_details.branch, public.vendor_bank_details.account_number, public.vendor_bank_details.ifsc,
           public.vendor_bank_details.account_type, public.vendor_bank_details.upi_id)
          is distinct from
          (excluded.details, excluded.account_name, excluded.bank_name, excluded.branch, excluded.account_number, excluded.ifsc,
           excluded.account_type, excluded.upi_id);
  end if;
end;
$$;

revoke execute on function public.set_vendor_bank_account(uuid, uuid, text, text, text, text, text, text, text, text) from public, anon;
grant execute on function public.set_vendor_bank_account(uuid, uuid, text, text, text, text, text, text, text, text) to authenticated;
