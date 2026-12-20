-- BTTC payroll: updates 0019 to 0023 combined (savings, terminate/resign, holiday observed, rehire, final pay hold, letters).
-- Paste everything into Supabase > SQL Editor and click Run once. Safe to run more than once.
-- Needed only if your database was set up before Dec 20, 2026 and you have not run these updates yet.

-- ===== update-0019.sql =====
-- Safe to run more than once. Run this after update-0018. Adds the Savings amount per employee.
-- Savings: a stored amount per employee (not deducted from pay). Set on the employee profile or the Savings page;
-- admin changes need the super admin's approval and every change is kept in the employee change log.
-- Safe to run more than once.

alter table public.employees add column if not exists savings numeric(12, 2) not null default 0;
alter table public.employees drop constraint if exists employees_savings_check;
alter table public.employees add constraint employees_savings_check check (savings >= 0);

-- Employee change approvals now also carry the savings amount.
create or replace function public.review_employee_request(p_id uuid, p_approve boolean, p_note text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  req public.employee_requests;
  r public.employees;
begin
  if not public.is_super_admin() then raise exception 'Only a super admin can approve'; end if;
  select * into req from public.employee_requests where id = p_id and status = 'pending' for update;
  if not found then raise exception 'Request not found or already reviewed'; end if;

  if p_approve then
    perform set_config('app.requested_by', req.requested_by, true);
    if req.kind = 'create' then
      r := jsonb_populate_record(null::public.employees,
             req.data || jsonb_build_object('id', gen_random_uuid(), 'created_at', now(), 'updated_at', now(),
                                            'thirteenth_month_eligible', coalesce((req.data->>'thirteenth_month_eligible')::boolean, true),
                                            'branch_id', req.branch_id));
      insert into public.employees select r.*;
    else
      select * into r from public.employees where id = req.employee_id;
      r := jsonb_populate_record(r, req.data);
      update public.employees set
      employee_no = r.employee_no,
      last_name = r.last_name,
      first_name = r.first_name,
      middle_name = r.middle_name,
      birth_date = r.birth_date,
      gender = r.gender,
      civil_status = r.civil_status,
      address = r.address,
      phone = r.phone,
      email = r.email,
      position = r.position,
      department = r.department,
      hire_date = r.hire_date,
      separation_date = r.separation_date,
      status = r.status,
      pay_basis = r.pay_basis,
      hourly_rate = round(r.daily_rate / 8, 4),
      daily_rate = r.daily_rate,
      monthly_rate = r.monthly_rate,
      days_per_year = r.days_per_year,
      shift_start = r.shift_start,
      shift_end = r.shift_end,
      break_minutes = r.break_minutes,
      rest_day = r.rest_day,
      tax_exempt = r.tax_exempt,
      no_sss = r.no_sss,
      no_philhealth = r.no_philhealth,
      no_pagibig = r.no_pagibig,
      thirteenth_month_eligible = r.thirteenth_month_eligible,
      sss_no = r.sss_no,
      philhealth_no = r.philhealth_no,
      pagibig_no = r.pagibig_no,
      tin = r.tin,
      bank_name = r.bank_name,
      bank_account_no = r.bank_account_no,
      emergency_contact_name = r.emergency_contact_name,
      emergency_contact_phone = r.emergency_contact_phone,
      notes = r.notes,
      savings = r.savings,
      updated_at = now()
      where id = req.employee_id;
    end if;
  end if;

  update public.employee_requests
     set status = case when p_approve then 'approved' else 'rejected' end,
         employee_id = coalesce(employee_id, case when p_approve then r.id end),
         reviewed_by = public.current_admin_email(), reviewed_at = now(), review_note = p_note
   where id = p_id;
  return coalesce(req.employee_id, r.id);
end $$;

-- ===== update-0020.sql =====
-- Safe to run more than once. Run this after update-0019. Adds termination and resignation (with approvals and letters).
-- Termination and resignation: requests with a reason and effective date, super admin approval, read-only profile
-- after approval, approver signature kept for the printed letter. Safe to run more than once.

alter table public.employees drop constraint if exists employees_status_check;
alter table public.employees add constraint employees_status_check
  check (status in ('active', 'inactive', 'terminated', 'separated'));

create table if not exists public.separations (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees (id) on delete cascade,
  kind text not null check (kind in ('terminated', 'resigned')),
  reason text not null,
  notice_date date not null default (now() at time zone 'Asia/Manila')::date,
  -- Termination: effective date. Resignation: last day of work. Paid up to and including this day.
  effective_date date not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'cancelled')),
  requested_by text default public.current_admin_email(),
  requested_by_name text,
  requested_at timestamptz not null default now(),
  reviewed_by text,
  approver_name text,
  approver_position text,
  approver_signature text,
  reviewed_at timestamptz,
  review_note text,
  savings_at_approval numeric(12, 2)
);
create unique index if not exists separations_one_open on public.separations (employee_id) where status in ('pending', 'approved');

alter table public.separations enable row level security;
drop policy if exists separations_read on public.separations;
create policy separations_read on public.separations for select to authenticated using (public.employee_in_branch(employee_id));
drop policy if exists separations_insert on public.separations;
create policy separations_insert on public.separations for insert to authenticated
  with check (public.employee_in_branch(employee_id) and status = 'pending');
drop policy if exists separations_update on public.separations;
create policy separations_update on public.separations for update to authenticated
  using (public.is_super_admin() and public.employee_in_branch(employee_id));

-- Super admin approves or rejects. Approval sets the employee's status and separation date (the change log shows
-- who asked and who approved) and keeps the approver's name, position and signature for the letter.
create or replace function public.review_separation(p_id uuid, p_approve boolean, p_note text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  s public.separations;
  a record;
begin
  if not public.is_super_admin() then raise exception 'Only a super admin can approve'; end if;
  select * into s from public.separations where id = p_id and status = 'pending' for update;
  if not found then raise exception 'Request not found or already reviewed'; end if;
  select full_name, position, signature into a from public.admins where user_id = auth.uid();
  if p_approve then
    perform set_config('app.requested_by', coalesce(s.requested_by, ''), true);
    update public.employees
       set status = case when s.kind = 'terminated' then 'terminated' else 'separated' end,
           separation_date = s.effective_date, updated_at = now()
     where id = s.employee_id;
  end if;
  update public.separations
     set status = case when p_approve then 'approved' else 'rejected' end,
         reviewed_by = public.current_admin_email(), reviewed_at = now(), review_note = p_note,
         approver_name = a.full_name, approver_position = a.position, approver_signature = a.signature,
         savings_at_approval = case when p_approve then (select savings from public.employees where id = s.employee_id) end
   where id = p_id;
  return s.employee_id;
end $$;

-- Super admin undoes an approved termination/resignation: the employee is active again.
create or replace function public.cancel_separation(p_id uuid, p_note text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare s public.separations;
begin
  if not public.is_super_admin() then raise exception 'Only a super admin can cancel'; end if;
  select * into s from public.separations where id = p_id and status = 'approved' for update;
  if not found then raise exception 'Not found'; end if;
  update public.employees set status = 'active', separation_date = null, updated_at = now() where id = s.employee_id;
  update public.separations set status = 'cancelled', review_note = coalesce(p_note, review_note) where id = p_id;
  return s.employee_id;
end $$;

-- Terminated and separated profiles are read only. Only the savings (paid out on the final payslip) may change,
-- and a super admin may make the employee active again.
create or replace function public.lock_separated_employee() returns trigger
language plpgsql set search_path = public as $$
begin
  if old.status in ('terminated', 'separated') then
    if new.status = 'active' and public.is_super_admin() then return new; end if;
    if (to_jsonb(new) - 'savings' - 'updated_at') is distinct from (to_jsonb(old) - 'savings' - 'updated_at') then
      raise exception 'This employee is % and the profile is read only.', old.status;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists employees_lock_separated on public.employees;
create trigger employees_lock_separated before update on public.employees
  for each row execute function public.lock_separated_employee();

-- ===== update-0021.sql =====
-- Safe to run more than once. Run this after update-0020. Adds the holiday "Observed" option.
-- Holidays can be marked "not observed": payroll then treats the day as an ordinary working day (no holiday pay
-- or premium). Default: observed. Safe to run more than once.
alter table public.holidays add column if not exists observed boolean not null default true;

create or replace function public.review_holiday_request(p_id uuid, p_approve boolean, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare req public.holiday_requests;
begin
  if not public.is_super_admin() then raise exception 'Only a super admin can approve'; end if;
  select * into req from public.holiday_requests where id = p_id and status = 'pending' for update;
  if not found then raise exception 'Request not found or already reviewed'; end if;
  if p_approve then
    if req.action in ('edit', 'remove') then
      delete from public.holidays where date = req.original_date;
    end if;
    if req.action in ('add', 'edit') then
      insert into public.holidays (date, name, type, observed)
      values ((req.data->>'date')::date, req.data->>'name', req.data->>'type', coalesce((req.data->>'observed')::boolean, true))
      on conflict (date) do update set name = excluded.name, type = excluded.type, observed = excluded.observed;
    end if;
  end if;
  update public.holiday_requests
     set status = case when p_approve then 'approved' else 'rejected' end,
         reviewed_by = public.current_admin_email(), reviewed_at = now(), review_note = p_note
   where id = p_id;
end $$;

-- ===== update-0022.sql =====
-- Safe to run more than once. Run this after update-0021. Adds the rehire date used when a termination or resignation is cancelled.
-- Rehire date: cancelling an approved termination/resignation makes the employee active again from a rehire date.
-- Days after the old separation date and before the rehire date are not paid (not employed).
alter table public.employees add column if not exists rehire_date date;
alter table public.employees add column if not exists previous_separation_date date;

drop function if exists public.cancel_separation(uuid, text);
create or replace function public.cancel_separation(p_id uuid, p_note text default null, p_rehire_date date default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare s public.separations;
begin
  if not public.is_super_admin() then raise exception 'Only a super admin can cancel'; end if;
  select * into s from public.separations where id = p_id and status = 'approved' for update;
  if not found then raise exception 'Not found'; end if;
  if p_rehire_date is null then raise exception 'Enter the rehire date'; end if;
  if p_rehire_date <= s.effective_date then
    -- Rehired on or before the separation took effect: no break in employment.
    update public.employees set status = 'active', separation_date = null, rehire_date = p_rehire_date,
      previous_separation_date = null, updated_at = now() where id = s.employee_id;
  else
    update public.employees set status = 'active', separation_date = null, rehire_date = p_rehire_date,
      previous_separation_date = s.effective_date, updated_at = now() where id = s.employee_id;
  end if;
  update public.separations set status = 'cancelled',
    review_note = trim(coalesce(p_note, review_note, '') || ' Rehire date: ' || to_char(p_rehire_date, 'Mon DD, YYYY') || '.')
   where id = p_id;
  return s.employee_id;
end $$;

-- ===== update-0023.sql =====
-- Safe to run more than once. Run this after update-0022. Adds the final pay hold, resignation letter files and the Rehire button.
-- Final pay hold and resignation letters.
-- 1) A final payslip (the one covering the last day) is held when the rest of the payroll is released.
--    It is released separately, within 30 days after the last day (DOLE Labor Advisory 06-20).
alter table public.payslips add column if not exists final_pay boolean not null default false;
alter table public.payslips add column if not exists release_by date;
alter table public.payslips add column if not exists released_at date;

-- Approved payslips stay locked, except for recording when a held final pay was released.
create or replace function public.prevent_locked_payslip_change() returns trigger
language plpgsql as $$
declare st text;
begin
  if tg_op = 'DELETE' and public.is_super_admin() then
    return old;
  end if;
  if tg_op = 'UPDATE' and (to_jsonb(new) - 'released_at') = (to_jsonb(old) - 'released_at') then
    return new;
  end if;
  select status into st from public.payroll_runs
   where id = coalesce(new.payroll_run_id, old.payroll_run_id);
  if st is not null and st <> 'draft' then
    raise exception 'Payroll run is % and can no longer be changed', st;
  end if;
  return coalesce(new, old);
end $$;

-- 2) Optional resignation (or termination) letter file, kept with the separation request.
create table if not exists public.separation_letters (
  separation_id uuid primary key references public.separations (id) on delete cascade,
  file_name text not null,
  mime text not null,
  data text not null, -- base64
  uploaded_by text default public.current_admin_email(),
  uploaded_at timestamptz not null default now()
);
alter table public.separation_letters enable row level security;
drop policy if exists separation_letters_read on public.separation_letters;
create policy separation_letters_read on public.separation_letters for select to authenticated
  using (exists (select 1 from public.separations s where s.id = separation_id and public.employee_in_branch(s.employee_id)));
drop policy if exists separation_letters_write on public.separation_letters;
create policy separation_letters_write on public.separation_letters for all to authenticated
  using (exists (select 1 from public.separations s where s.id = separation_id and public.employee_in_branch(s.employee_id)))
  with check (exists (select 1 from public.separations s where s.id = separation_id and public.employee_in_branch(s.employee_id)));

-- 3) Terminations can't be cancelled. A resignation can be cancelled only up to the last day (while rendering).
--    After the effective date / last day, the employee can only be rehired (from a rehire date); the separation stays on record.
alter table public.separations drop constraint if exists separations_status_check;
alter table public.separations add constraint separations_status_check
  check (status in ('pending', 'approved', 'rejected', 'cancelled', 'rehired'));

drop function if exists public.cancel_separation(uuid, text, date);
drop function if exists public.cancel_separation(uuid, text);
create or replace function public.cancel_separation(p_id uuid, p_note text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare s public.separations;
begin
  if not public.is_super_admin() then raise exception 'Only a super admin can cancel'; end if;
  select * into s from public.separations where id = p_id and status = 'approved' for update;
  if not found then raise exception 'Not found'; end if;
  if s.kind <> 'resigned' then raise exception 'A termination cannot be cancelled. Use Rehire after the effective date.'; end if;
  if s.effective_date < (now() at time zone 'Asia/Manila')::date then
    raise exception 'The last day has passed. Use Rehire instead.';
  end if;
  update public.employees set status = 'active', separation_date = null, updated_at = now() where id = s.employee_id;
  update public.separations set status = 'cancelled', review_note = coalesce(p_note, review_note) where id = p_id;
  return s.employee_id;
end $$;

create or replace function public.rehire_employee(p_id uuid, p_rehire_date date)
returns uuid language plpgsql security definer set search_path = public as $$
declare s public.separations;
begin
  if not public.is_super_admin() then raise exception 'Only a super admin can rehire'; end if;
  select * into s from public.separations where id = p_id and status = 'approved' for update;
  if not found then raise exception 'Not found'; end if;
  if s.effective_date >= (now() at time zone 'Asia/Manila')::date then
    raise exception 'The employee can be rehired only after the % date.', case when s.kind = 'resigned' then 'last' else 'effective' end;
  end if;
  if p_rehire_date is null or p_rehire_date <= s.effective_date then
    raise exception 'The rehire date must be after %.', to_char(s.effective_date, 'Mon DD, YYYY');
  end if;
  update public.employees set status = 'active', separation_date = null, rehire_date = p_rehire_date,
    previous_separation_date = s.effective_date, updated_at = now() where id = s.employee_id;
  update public.separations set status = 'rehired',
    review_note = trim(coalesce(review_note, '') || ' Rehired from ' || to_char(p_rehire_date, 'Mon DD, YYYY') || '.')
   where id = p_id;
  return s.employee_id;
end $$;
