-- Run this ONLY if you already ran setup.sql before (and update-0005.sql). Adds roles, approvals, logs and rate settings.
-- Roles (admin / super admin), approvals, change logs, editable contribution rates.

-- Roles ----------------------------------------------------------------------
alter table public.admins
  add column role text not null default 'admin' check (role in ('admin', 'super_admin')),
  add column email text;
update public.admins a set email = u.email from auth.users u where u.id = a.user_id;

create or replace function public.is_super_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admins where user_id = auth.uid() and role = 'super_admin');
$$;

create or replace function public.current_admin_email() returns text
language sql stable security definer set search_path = public as $$
  select email from public.admins where user_id = auth.uid();
$$;

-- Only a super admin may change roles or remove admins.
drop policy if exists admin_all on public.admins;
create policy admins_read on public.admins for select to authenticated using (public.is_admin());
create policy admins_write on public.admins for all to authenticated
  using (public.is_super_admin()) with check (public.is_super_admin());

-- New sign-ups (demo mode) become plain admins and keep their email.
create or replace function public.grant_admin_on_signup() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select open_signup from public.app_settings) then
    insert into public.admins (user_id, email, role) values (new.id, new.email, 'admin') on conflict do nothing;
  end if;
  return new;
end $$;

-- Contribution rates (defaults are the 2025/2026 standard) -------------------
alter table public.app_settings
  add column sss_employee_rate numeric(6, 4) not null default 0.05,
  add column sss_employer_rate numeric(6, 4) not null default 0.10,
  add column sss_min_msc numeric(12, 2) not null default 5000,
  add column sss_max_msc numeric(12, 2) not null default 35000,
  add column philhealth_rate numeric(6, 4) not null default 0.05,
  add column philhealth_floor numeric(12, 2) not null default 10000,
  add column philhealth_ceiling numeric(12, 2) not null default 100000,
  add column pagibig_employee_rate numeric(6, 4) not null default 0.02,
  add column pagibig_employer_rate numeric(6, 4) not null default 0.02,
  add column pagibig_max_salary numeric(12, 2) not null default 10000,
  add column payment_mode text not null default 'Cash';
create policy settings_write on public.app_settings for update to authenticated
  using (public.is_super_admin()) with check (public.is_super_admin());

-- Employees: admins read; only super admins write. Admins submit change requests instead.
drop policy if exists admin_all on public.employees;
create policy employees_read on public.employees for select to authenticated using (public.is_admin());
create policy employees_write on public.employees for all to authenticated
  using (public.is_super_admin()) with check (public.is_super_admin());

create table public.employee_requests (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid references public.employees (id) on delete cascade, -- null = new employee
  kind text not null check (kind in ('create', 'update')),
  data jsonb not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  requested_by text not null default public.current_admin_email(),
  requested_at timestamptz not null default now(),
  reviewed_by text,
  reviewed_at timestamptz,
  review_note text
);
alter table public.employee_requests enable row level security;
create policy requests_read on public.employee_requests for select to authenticated using (public.is_admin());
create policy requests_insert on public.employee_requests for insert to authenticated
  with check (public.is_admin() and status = 'pending');
create policy requests_review on public.employee_requests for update to authenticated
  using (public.is_super_admin()) with check (public.is_super_admin());

-- Change log for every employee insert/update.
create table public.employee_logs (
  id bigint generated always as identity primary key,
  employee_id uuid not null references public.employees (id) on delete cascade,
  action text not null,
  changes jsonb not null default '{}',
  changed_by text,
  approved_by text,
  changed_at timestamptz not null default now()
);
alter table public.employee_logs enable row level security;
create policy logs_read on public.employee_logs for select to authenticated using (public.is_admin());

create or replace function public.log_employee_change() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  diff jsonb := '{}';
  k text;
  requester text := nullif(current_setting('app.requested_by', true), '');
begin
  if tg_op = 'INSERT' then
    insert into employee_logs (employee_id, action, changes, changed_by, approved_by)
    values (new.id, 'created', '{}', coalesce(requester, current_admin_email()),
            case when requester is not null then current_admin_email() end);
    return new;
  end if;
  for k in select jsonb_object_keys(to_jsonb(new)) loop
    if k not in ('updated_at') and to_jsonb(new) -> k is distinct from to_jsonb(old) -> k then
      diff := diff || jsonb_build_object(k, jsonb_build_array(to_jsonb(old) -> k, to_jsonb(new) -> k));
    end if;
  end loop;
  if diff <> '{}' then
    insert into employee_logs (employee_id, action, changes, changed_by, approved_by)
    values (new.id, 'updated', diff, coalesce(requester, current_admin_email()),
            case when requester is not null then current_admin_email() end);
  end if;
  return new;
end $$;
create trigger employees_log after insert or update on public.employees
  for each row execute function public.log_employee_change();

-- Payroll approval: draft -> submitted -> finalized (approved by super admin) -> paid (released).
alter table public.payroll_runs drop constraint payroll_runs_status_check;
alter table public.payroll_runs add constraint payroll_runs_status_check
  check (status in ('draft', 'submitted', 'finalized', 'paid'));
alter table public.payroll_runs
  add column submitted_by text,
  add column approved_by text,
  add column released_at date;

create or replace function public.guard_run_approval() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'finalized' and old.status is distinct from 'finalized' and not public.is_super_admin() then
    raise exception 'Only a super admin can approve payroll';
  end if;
  if old.status in ('finalized', 'paid') and new.status in ('draft', 'submitted') then
    raise exception 'Approved payroll can no longer be changed';
  end if;
  return new;
end $$;
create trigger payroll_runs_guard before update on public.payroll_runs
  for each row execute function public.guard_run_approval();

-- Super admin approves (or rejects) an employee request. Runs as one transaction so the
-- change log records who requested it and who approved it.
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
             req.data || jsonb_build_object('id', gen_random_uuid(), 'created_at', now(), 'updated_at', now()));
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
      hourly_rate = r.hourly_rate,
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
      sss_no = r.sss_no,
      philhealth_no = r.philhealth_no,
      pagibig_no = r.pagibig_no,
      tin = r.tin,
      bank_name = r.bank_name,
      bank_account_no = r.bank_account_no,
      emergency_contact_name = r.emergency_contact_name,
      emergency_contact_phone = r.emergency_contact_phone,
      notes = r.notes,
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
