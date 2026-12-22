-- BTTC payroll: full database setup (all migrations combined). Copy everything, paste into Supabase > SQL Editor, click Run once.

-- ===== supabase/migrations/0001_init.sql =====
-- BTTC payroll schema. Run in the Supabase SQL editor (or `supabase db push`).

create extension if not exists pgcrypto;

-- Admin users allowed into the app. Add a row after creating the user in Supabase Auth.
create table public.admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;

create table public.employees (
  id uuid primary key default gen_random_uuid(),
  employee_no text unique not null,
  last_name text not null,
  first_name text not null,
  middle_name text,
  birth_date date,
  gender text,
  civil_status text,
  address text,
  phone text,
  email text,
  position text,
  department text,
  hire_date date,
  separation_date date,
  status text not null default 'active' check (status in ('active', 'inactive')),
  monthly_rate numeric(12, 2) not null check (monthly_rate >= 0),
  days_per_year int not null default 313 check (days_per_year in (261, 313, 365)),
  rest_day smallint not null default 0 check (rest_day between 0 and 6), -- 0 = Sunday
  tax_exempt boolean not null default false,
  no_sss boolean not null default false,
  no_philhealth boolean not null default false,
  no_pagibig boolean not null default false,
  sss_no text,
  philhealth_no text,
  pagibig_no text,
  tin text,
  bank_name text,
  bank_account_no text,
  emergency_contact_name text,
  emergency_contact_phone text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.holidays (
  date date primary key,
  name text not null,
  type text not null check (type in ('regular', 'special', 'double'))
);

create table public.attendance (
  employee_id uuid not null references public.employees (id) on delete cascade,
  date date not null,
  status text not null default 'present'
    check (status in ('present', 'absent', 'off', 'paid_leave', 'unpaid_leave')),
  hours_worked numeric(4, 2) not null default 8 check (hours_worked between 0 and 8),
  late_minutes int not null default 0 check (late_minutes >= 0),
  undertime_minutes int not null default 0 check (undertime_minutes >= 0),
  overtime_hours numeric(4, 2) not null default 0 check (overtime_hours >= 0),
  night_diff_hours numeric(4, 2) not null default 0 check (night_diff_hours >= 0),
  remarks text,
  primary key (employee_id, date)
);

-- Recurring deductions (loans, cash advances) taken every payday until paid off.
create table public.deductions (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees (id) on delete cascade,
  type text not null, -- e.g. 'SSS Loan', 'Pag-IBIG Loan', 'Cash Advance', 'Shortage'
  description text,
  amount_per_payday numeric(12, 2) not null check (amount_per_payday > 0),
  total_amount numeric(12, 2), -- null = no end (deduct until deactivated)
  balance numeric(12, 2),
  start_date date not null default current_date,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- One-time earnings or deductions for a specific payroll run.
create table public.payroll_runs (
  id uuid primary key default gen_random_uuid(),
  period_start date not null,
  period_end date not null,
  pay_date date not null,
  cutoff smallint not null check (cutoff in (1, 2)),
  status text not null default 'draft' check (status in ('draft', 'finalized', 'paid')),
  created_at timestamptz not null default now(),
  finalized_at timestamptz,
  unique (period_start, period_end)
);

create table public.adjustments (
  id uuid primary key default gen_random_uuid(),
  payroll_run_id uuid not null references public.payroll_runs (id) on delete cascade,
  employee_id uuid not null references public.employees (id) on delete cascade,
  kind text not null check (kind in ('taxable_allowance', 'nontaxable_allowance', 'deduction')),
  label text not null,
  amount numeric(12, 2) not null check (amount > 0)
);

-- Saved results. Stored, never recomputed, so a finalized payslip never changes.
create table public.payslips (
  id uuid primary key default gen_random_uuid(),
  payroll_run_id uuid not null references public.payroll_runs (id) on delete cascade,
  employee_id uuid not null references public.employees (id) on delete restrict,
  employee_snapshot jsonb not null, -- name, position, ids, rate at the time
  gross_pay numeric(12, 2) not null,
  total_deductions numeric(12, 2) not null,
  net_pay numeric(12, 2) not null,
  details jsonb not null, -- full PayslipResult + itemized deductions
  created_at timestamptz not null default now(),
  unique (payroll_run_id, employee_id)
);

create index on public.attendance (date);
create index on public.deductions (employee_id) where active;
create index on public.payslips (employee_id);

-- Row-level security: only admins can read or write anything.
do $$
declare t text;
begin
  foreach t in array array['admins','employees','holidays','attendance','deductions',
                           'payroll_runs','adjustments','payslips']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy admin_all on public.%I for all to authenticated
                    using (public.is_admin()) with check (public.is_admin())', t);
  end loop;
end $$;

-- Keep finalized payroll locked.
create or replace function public.prevent_locked_payslip_change() returns trigger
language plpgsql as $$
declare st text;
begin
  select status into st from public.payroll_runs
   where id = coalesce(new.payroll_run_id, old.payroll_run_id);
  if st <> 'draft' then
    raise exception 'Payroll run is % and can no longer be changed', st;
  end if;
  return coalesce(new, old);
end $$;

create trigger payslips_locked before insert or update or delete on public.payslips
  for each row execute function public.prevent_locked_payslip_change();
create trigger adjustments_locked before insert or update or delete on public.adjustments
  for each row execute function public.prevent_locked_payslip_change();

-- ===== supabase/migrations/0002_holidays.sql =====
-- Holidays for the rest of 2026 and for 2027 (Proclamation No. 1427).
-- Eid'l Fitr and Eid'l Adha are declared separately each year; add them once announced.
insert into public.holidays (date, name, type) values
  ('2026-12-08', 'Feast of the Immaculate Conception', 'special'),
  ('2026-12-24', 'Christmas Eve', 'special'),
  ('2026-12-25', 'Christmas Day', 'regular'),
  ('2026-12-30', 'Rizal Day', 'regular'),
  ('2026-12-31', 'Last Day of the Year', 'special'),
  ('2027-01-01', 'New Year''s Day', 'regular'),
  ('2027-02-06', 'Chinese New Year', 'special'),
  ('2027-03-25', 'Maundy Thursday', 'regular'),
  ('2027-03-26', 'Good Friday', 'regular'),
  ('2027-03-27', 'Black Saturday', 'special'),
  ('2027-04-09', 'Araw ng Kagitingan', 'regular'),
  ('2027-05-01', 'Labor Day', 'regular'),
  ('2027-06-12', 'Independence Day', 'regular'),
  ('2027-08-21', 'Ninoy Aquino Day', 'special'),
  ('2027-08-30', 'National Heroes Day', 'regular'),
  ('2027-11-01', 'All Saints'' Day', 'special'),
  ('2027-11-02', 'All Souls'' Day', 'special'),
  ('2027-11-30', 'Bonifacio Day', 'regular'),
  ('2027-12-08', 'Feast of the Immaculate Conception', 'special'),
  ('2027-12-24', 'Christmas Eve', 'special'),
  ('2027-12-25', 'Christmas Day', 'regular'),
  ('2027-12-30', 'Rizal Day', 'regular'),
  ('2027-12-31', 'Last Day of the Year', 'special')
on conflict (date) do nothing;

-- ===== supabase/migrations/0003_leave_13th_month.sql =====
-- Leave balances, 13th month pay runs.

alter table public.attendance add column leave_type text;

create table public.leave_credits (
  employee_id uuid not null references public.employees (id) on delete cascade,
  year int not null,
  leave_type text not null, -- 'SIL', 'VL', 'SL', 'Other'
  days numeric(5, 2) not null check (days >= 0),
  note text,
  primary key (employee_id, year, leave_type)
);
alter table public.leave_credits enable row level security;
create policy admin_all on public.leave_credits for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

alter table public.payroll_runs
  add column kind text not null default 'regular' check (kind in ('regular', 'thirteenth_month'));

-- 'prior_basic' records basic salary earned before the system was used, for 13th month pay.
alter table public.adjustments drop constraint adjustments_kind_check;
alter table public.adjustments add constraint adjustments_kind_check
  check (kind in ('taxable_allowance', 'nontaxable_allowance', 'deduction', 'prior_basic'));

-- ===== supabase/migrations/0004_demo_signup.sql =====
-- Demo mode: anyone who signs up on the site becomes an admin while open_signup is true.
-- Turn it off before real payroll data goes in:
--   update public.app_settings set open_signup = false;

create table public.app_settings (
  id boolean primary key default true check (id), -- single row
  open_signup boolean not null default false
);
insert into public.app_settings (open_signup) values (true);
alter table public.app_settings enable row level security;
create policy read_settings on public.app_settings for select to anon, authenticated using (true);

create or replace function public.grant_admin_on_signup() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select open_signup from public.app_settings) then
    insert into public.admins (user_id) values (new.id) on conflict do nothing;
  end if;
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.grant_admin_on_signup();

-- ===== supabase/migrations/0005_hourly_time_in_out.sql =====
-- Hourly pay and time in / time out.

alter table public.employees
  add column pay_basis text not null default 'hourly' check (pay_basis in ('hourly', 'monthly')),
  add column hourly_rate numeric(10, 2) not null default 0 check (hourly_rate >= 0),
  add column shift_start time not null default '08:00',
  add column shift_end time not null default '17:00',
  add column break_minutes int not null default 60 check (break_minutes between 0 and 240);
alter table public.employees alter column monthly_rate set default 0;

alter table public.attendance
  add column time_in time,
  add column time_out time,
  add column break_minutes int check (break_minutes between 0 and 240);

-- ===== supabase/migrations/0006_roles_approvals_settings.sql =====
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

-- ===== supabase/migrations/0007_deletions.sql =====
-- Super admins may delete employees, payslips and payroll runs (even approved ones). Deletions are recorded.

create or replace function public.prevent_locked_payslip_change() returns trigger
language plpgsql as $$
declare st text;
begin
  if tg_op = 'DELETE' and public.is_super_admin() then
    return old;
  end if;
  select status into st from public.payroll_runs
   where id = coalesce(new.payroll_run_id, old.payroll_run_id);
  if st is not null and st <> 'draft' then
    raise exception 'Payroll run is % and can no longer be changed', st;
  end if;
  return coalesce(new, old);
end $$;

create table public.deletion_log (
  id bigint generated always as identity primary key,
  what text not null,          -- 'employee', 'payslip', 'payroll'
  description text not null,
  details jsonb,
  deleted_by text default public.current_admin_email(),
  deleted_at timestamptz not null default now()
);
alter table public.deletion_log enable row level security;
create policy deletion_read on public.deletion_log for select to authenticated using (public.is_admin());
create policy deletion_insert on public.deletion_log for insert to authenticated with check (public.is_super_admin());

-- Only super admins may delete payroll runs that are no longer drafts.
drop policy if exists admin_all on public.payroll_runs;
create policy runs_read on public.payroll_runs for select to authenticated using (public.is_admin());
create policy runs_insert on public.payroll_runs for insert to authenticated with check (public.is_admin());
create policy runs_update on public.payroll_runs for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy runs_delete on public.payroll_runs for delete to authenticated
  using (public.is_super_admin() or (public.is_admin() and status = 'draft'));

-- ===== supabase/migrations/0008_holiday_approvals_13th_month.sql =====
-- Holiday approvals, automatic 13th month pay, 13th month eligibility.

alter table public.employees add column thirteenth_month_eligible boolean not null default true;

-- When 13th month pay is added to the regular payroll (default: December, 15th payday).
alter table public.app_settings
  add column thirteenth_month_month smallint not null default 12 check (thirteenth_month_month between 1 and 12),
  add column thirteenth_month_cutoff smallint not null default 1 check (thirteenth_month_cutoff in (1, 2));

-- Holidays: admins read; super admins write. Admins submit requests.
drop policy if exists admin_all on public.holidays;
create policy holidays_read on public.holidays for select to authenticated using (public.is_admin());
create policy holidays_write on public.holidays for all to authenticated
  using (public.is_super_admin()) with check (public.is_super_admin());

create table public.holiday_requests (
  id uuid primary key default gen_random_uuid(),
  action text not null check (action in ('add', 'edit', 'remove')),
  original_date date, -- the holiday being edited or removed
  data jsonb not null default '{}', -- {date, name, type}
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  requested_by text not null default public.current_admin_email(),
  requested_at timestamptz not null default now(),
  reviewed_by text,
  reviewed_at timestamptz,
  review_note text
);
alter table public.holiday_requests enable row level security;
create policy hreq_read on public.holiday_requests for select to authenticated using (public.is_admin());
create policy hreq_insert on public.holiday_requests for insert to authenticated
  with check (public.is_admin() and status = 'pending');
create policy hreq_review on public.holiday_requests for update to authenticated
  using (public.is_super_admin()) with check (public.is_super_admin());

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
      insert into public.holidays (date, name, type)
      values ((req.data->>'date')::date, req.data->>'name', req.data->>'type')
      on conflict (date) do update set name = excluded.name, type = excluded.type;
    end if;
  end if;
  update public.holiday_requests
     set status = case when p_approve then 'approved' else 'rejected' end,
         reviewed_by = public.current_admin_email(), reviewed_at = now(), review_note = p_note
   where id = p_id;
end $$;

-- Employee approvals now include 13th month eligibility.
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
                                            'thirteenth_month_eligible', coalesce((req.data->>'thirteenth_month_eligible')::boolean, true)));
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

-- ===== supabase/migrations/0009_branches_users.sql =====
-- Branches (Daet, Legazpi), branch-scoped data, and user management by the super admin.

-- Branches -------------------------------------------------------------------
create table public.branches (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  address text not null default '',
  tin text not null default '',
  sort int not null default 0
);
alter table public.branches enable row level security;
create policy branches_read on public.branches for select to authenticated using (public.is_admin());
create policy branches_write on public.branches for all to authenticated
  using (public.is_super_admin()) with check (public.is_super_admin());
insert into public.branches (name, sort) values ('Daet', 1), ('Legazpi', 2) on conflict (name) do nothing;

create or replace function public.first_branch() returns uuid
language sql stable security definer set search_path = public as $$
  select id from public.branches order by sort, name limit 1;
$$;

-- Each admin belongs to one branch. Super admins pick a branch in the app (sent as the x-branch header).
alter table public.admins add column if not exists branch_id uuid references public.branches (id) on delete set null;
update public.admins set branch_id = public.first_branch() where branch_id is null;

create or replace function public.current_branch() returns uuid
language plpgsql stable security definer set search_path = public as $$
declare
  v_role text;
  v_branch uuid;
  v_header text;
begin
  select role, branch_id into v_role, v_branch from public.admins where user_id = auth.uid();
  if v_role is null then return null; end if;
  if v_role = 'super_admin' then
    v_header := nullif(current_setting('request.headers', true), '')::json ->> 'x-branch';
    select id into v_branch from public.branches where id::text = v_header;
    return coalesce(v_branch, public.first_branch());
  end if;
  return v_branch;
end $$;

-- Branch columns -------------------------------------------------------------
alter table public.employees add column if not exists branch_id uuid references public.branches (id);
update public.employees set branch_id = public.first_branch() where branch_id is null;
alter table public.employees alter column branch_id set default public.current_branch(), alter column branch_id set not null;

alter table public.payroll_runs add column if not exists branch_id uuid references public.branches (id);
update public.payroll_runs set branch_id = public.first_branch() where branch_id is null;
alter table public.payroll_runs alter column branch_id set default public.current_branch(), alter column branch_id set not null;
alter table public.payroll_runs drop constraint if exists payroll_runs_period_start_period_end_key;
alter table public.payroll_runs add constraint payroll_runs_branch_period_key unique (branch_id, period_start, period_end);

alter table public.employee_requests add column if not exists branch_id uuid references public.branches (id) on delete cascade;
update public.employee_requests r set branch_id = coalesce((select e.branch_id from public.employees e where e.id = r.employee_id), public.first_branch())
  where branch_id is null;
alter table public.employee_requests alter column branch_id set default public.current_branch(), alter column branch_id set not null;

create or replace function public.employee_in_branch(p_employee uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.employees where id = p_employee and branch_id = public.current_branch());
$$;

create or replace function public.run_in_branch(p_run uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.payroll_runs where id = p_run and branch_id = public.current_branch());
$$;

-- Branch-scoped access ---------------------------------------------------------
drop policy if exists employees_read on public.employees;
drop policy if exists employees_write on public.employees;
create policy employees_read on public.employees for select to authenticated
  using (branch_id = (select public.current_branch()));
create policy employees_write on public.employees for all to authenticated
  using (public.is_super_admin() and branch_id = (select public.current_branch()))
  with check (public.is_super_admin());

drop policy if exists requests_read on public.employee_requests;
drop policy if exists requests_insert on public.employee_requests;
create policy requests_read on public.employee_requests for select to authenticated
  using (branch_id = (select public.current_branch()));
create policy requests_insert on public.employee_requests for insert to authenticated
  with check (public.is_admin() and status = 'pending' and branch_id = (select public.current_branch()));

drop policy if exists runs_read on public.payroll_runs;
drop policy if exists runs_insert on public.payroll_runs;
drop policy if exists runs_update on public.payroll_runs;
drop policy if exists runs_delete on public.payroll_runs;
create policy runs_read on public.payroll_runs for select to authenticated
  using (branch_id = (select public.current_branch()));
create policy runs_insert on public.payroll_runs for insert to authenticated
  with check (public.is_admin() and branch_id = (select public.current_branch()));
create policy runs_update on public.payroll_runs for update to authenticated
  using (branch_id = (select public.current_branch())) with check (branch_id = (select public.current_branch()));
create policy runs_delete on public.payroll_runs for delete to authenticated
  using (branch_id = (select public.current_branch()) and (public.is_super_admin() or status = 'draft'));

do $$
declare t text;
begin
  foreach t in array array['attendance', 'deductions', 'leave_credits'] loop
    execute format('drop policy if exists admin_all on public.%I', t);
    execute format('create policy branch_all on public.%I for all to authenticated
                    using (public.employee_in_branch(employee_id)) with check (public.employee_in_branch(employee_id))', t);
  end loop;
  foreach t in array array['payslips', 'adjustments'] loop
    execute format('drop policy if exists admin_all on public.%I', t);
    execute format('create policy branch_all on public.%I for all to authenticated
                    using (public.run_in_branch(payroll_run_id)) with check (public.run_in_branch(payroll_run_id))', t);
  end loop;
end $$;

drop policy if exists logs_read on public.employee_logs;
create policy logs_read on public.employee_logs for select to authenticated using (public.employee_in_branch(employee_id));

-- Sign-up is closed: the super admin creates users in Settings.
update public.app_settings set open_signup = false;

-- User management (super admin) -------------------------------------------------
create or replace function public.list_app_users()
returns table (user_id uuid, email text, role text, branch_id uuid, confirmed boolean, created_at timestamptz, last_sign_in_at timestamptz)
language sql stable security definer set search_path = public as $$
  select a.user_id, coalesce(a.email, u.email), a.role, a.branch_id, u.email_confirmed_at is not null, a.created_at, u.last_sign_in_at
  from public.admins a join auth.users u on u.id = a.user_id
  where public.is_admin()
  order by a.created_at;
$$;

create or replace function public.create_app_user(p_email text, p_password text, p_role text, p_branch uuid, p_confirm boolean)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_id uuid := gen_random_uuid();
  v_email text := lower(trim(p_email));
begin
  if not public.is_super_admin() then raise exception 'Only a super admin can create users'; end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Enter a valid email address'; end if;
  if length(coalesce(p_password, '')) < 8 then raise exception 'Password must be at least 8 characters'; end if;
  if p_role not in ('admin', 'super_admin') then raise exception 'Unknown role'; end if;
  if exists (select 1 from auth.users where lower(email) = v_email) then raise exception 'A user with that email already exists'; end if;

  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, email_change, email_change_token_new, recovery_token)
  values ('00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', v_email,
    extensions.crypt(p_password, extensions.gen_salt('bf')), case when p_confirm then now() end,
    '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '');
  insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), v_id, v_id::text,
    jsonb_build_object('sub', v_id::text, 'email', v_email, 'email_verified', p_confirm),
    'email', null, now(), now());
  insert into public.admins (user_id, email, role, branch_id)
  values (v_id, v_email, p_role, coalesce(p_branch, public.first_branch()))
  on conflict (user_id) do update set email = excluded.email, role = excluded.role, branch_id = excluded.branch_id;
  return v_id;
end $$;

create or replace function public.confirm_app_user(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_super_admin() then raise exception 'Only a super admin can confirm users'; end if;
  update auth.users set email_confirmed_at = coalesce(email_confirmed_at, now()), updated_at = now() where id = p_user;
end $$;

create or replace function public.set_app_user_password(p_user uuid, p_password text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_super_admin() then raise exception 'Only a super admin can reset passwords'; end if;
  if length(coalesce(p_password, '')) < 8 then raise exception 'Password must be at least 8 characters'; end if;
  update auth.users set encrypted_password = extensions.crypt(p_password, extensions.gen_salt('bf')), updated_at = now()
   where id = p_user;
end $$;

-- New employees from approved requests go to the branch the request was made in.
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

-- ===== supabase/migrations/0010_invites_idle_logout.sql =====
-- Email invites instead of admin-set passwords, self-confirm after setting a password, idle logout setting.

alter table public.app_settings
  add column if not exists idle_logout_minutes int not null default 5 check (idle_logout_minutes between 1 and 480);

-- Only super admins see the user list.
create or replace function public.list_app_users()
returns table (user_id uuid, email text, role text, branch_id uuid, confirmed boolean, created_at timestamptz, last_sign_in_at timestamptz)
language sql stable security definer set search_path = public as $$
  select a.user_id, coalesce(a.email, u.email), a.role, a.branch_id, u.email_confirmed_at is not null, a.created_at, u.last_sign_in_at
  from public.admins a join auth.users u on u.id = a.user_id
  where public.is_super_admin()
  order by a.created_at;
$$;

-- New users get a random password they never see; the app then emails them a link to set their own.
drop function if exists public.create_app_user(text, text, text, uuid, boolean);
drop function if exists public.set_app_user_password(uuid, text);

create or replace function public.create_app_user(p_email text, p_role text, p_branch uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_id uuid := gen_random_uuid();
  v_email text := lower(trim(p_email));
begin
  if not public.is_super_admin() then raise exception 'Only a super admin can create users'; end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Enter a valid email address'; end if;
  if p_role not in ('admin', 'super_admin') then raise exception 'Unknown role'; end if;
  if exists (select 1 from auth.users where lower(email) = v_email) then raise exception 'A user with that email already exists'; end if;

  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, email_change, email_change_token_new, recovery_token)
  values ('00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', v_email,
    extensions.crypt(encode(extensions.gen_random_bytes(24), 'base64'), extensions.gen_salt('bf')), null,
    '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '');
  insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), v_id, v_id::text,
    jsonb_build_object('sub', v_id::text, 'email', v_email, 'email_verified', false),
    'email', null, now(), now());
  insert into public.admins (user_id, email, role, branch_id)
  values (v_id, v_email, p_role, coalesce(p_branch, public.first_branch()))
  on conflict (user_id) do update set email = excluded.email, role = excluded.role, branch_id = excluded.branch_id;
  return v_id;
end $$;

-- Opening the emailed link proves the user owns the address, so they may confirm it themselves.
create or replace function public.confirm_own_email() returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  update auth.users set email_confirmed_at = coalesce(email_confirmed_at, now()), updated_at = now() where id = auth.uid();
  update auth.identities set identity_data = identity_data || '{"email_verified": true}'
   where user_id = auth.uid() and provider = 'email';
end $$;

-- ===== supabase/migrations/0011_201_file_memos.sql =====
-- 201 employee file (2x2 photo, drawn signature) and memo issuance.

-- Photos and signatures live in their own table so employee lists stay light.
create table if not exists public.employee_media (
  employee_id uuid primary key references public.employees (id) on delete cascade,
  photo text,      -- data:image/jpeg;base64,... (2x2 ID photo, resized in the browser)
  signature text,  -- data:image/png;base64,... (drawn with the mouse or finger)
  updated_at timestamptz not null default now()
);
alter table public.employee_media enable row level security;
drop policy if exists media_read on public.employee_media;
create policy media_read on public.employee_media for select to authenticated
  using (public.employee_in_branch(employee_id));
drop policy if exists media_write on public.employee_media;
create policy media_write on public.employee_media for all to authenticated
  using (public.is_super_admin() and public.employee_in_branch(employee_id))
  with check (public.is_super_admin() and public.employee_in_branch(employee_id));

create or replace function public.log_media_change() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  diff jsonb := '{}';
  requester text := nullif(current_setting('app.requested_by', true), '');
begin
  if new.photo is distinct from (case when tg_op = 'UPDATE' then old.photo end) then
    diff := diff || jsonb_build_object('photo', jsonb_build_array(null, case when new.photo is null then 'removed' else 'updated' end));
  end if;
  if new.signature is distinct from (case when tg_op = 'UPDATE' then old.signature end) then
    diff := diff || jsonb_build_object('signature', jsonb_build_array(null, case when new.signature is null then 'removed' else 'updated' end));
  end if;
  if diff <> '{}' then
    insert into employee_logs (employee_id, action, changes, changed_by, approved_by)
    values (new.employee_id, 'updated', diff, coalesce(requester, current_admin_email()),
            case when requester is not null then current_admin_email() end);
  end if;
  return new;
end $$;
drop trigger if exists employee_media_log on public.employee_media;
create trigger employee_media_log after insert or update on public.employee_media
  for each row execute function public.log_media_change();

-- Approved admin requests may carry a new photo or signature.
create or replace function public.apply_media_from_request() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'approved' and old.status = 'pending' and new.employee_id is not null
     and (new.data ? 'photo' or new.data ? 'signature') then
    perform set_config('app.requested_by', new.requested_by, true);
    insert into public.employee_media (employee_id, photo, signature)
    values (new.employee_id, new.data->>'photo', new.data->>'signature')
    on conflict (employee_id) do update set
      photo = case when new.data ? 'photo' then excluded.photo else employee_media.photo end,
      signature = case when new.data ? 'signature' then excluded.signature else employee_media.signature end,
      updated_at = now();
  end if;
  return new;
end $$;
drop trigger if exists employee_requests_media on public.employee_requests;
create trigger employee_requests_media after update on public.employee_requests
  for each row execute function public.apply_media_from_request();

-- Memos --------------------------------------------------------------------------
create table if not exists public.memos (
  id uuid primary key default gen_random_uuid(),
  memo_no bigint generated always as identity,
  employee_id uuid not null references public.employees (id) on delete cascade,
  memo_date date not null default current_date,
  kind text not null default 'General',
  subject text not null,
  body text not null,
  issued_by_name text not null,
  issued_by_position text,
  issuer_signature text,
  employee_signature text,
  acknowledged_at timestamptz,
  created_by text not null default public.current_admin_email(),
  created_at timestamptz not null default now()
);
create index if not exists memos_employee_id_idx on public.memos (employee_id);
alter table public.memos enable row level security;
drop policy if exists memos_read on public.memos;
create policy memos_read on public.memos for select to authenticated using (public.employee_in_branch(employee_id));
drop policy if exists memos_insert on public.memos;
create policy memos_insert on public.memos for insert to authenticated with check (public.employee_in_branch(employee_id));
drop policy if exists memos_update on public.memos;
create policy memos_update on public.memos for update to authenticated
  using (public.employee_in_branch(employee_id)) with check (public.employee_in_branch(employee_id));
drop policy if exists memos_delete on public.memos;
create policy memos_delete on public.memos for delete to authenticated
  using (public.is_super_admin() and public.employee_in_branch(employee_id));

-- ===== supabase/migrations/0012_memo_flow_signatures_uploads.sql =====
-- Saved signatures for users, memo approval flow, signature dates, fingerprint attendance uploads.

-- Each admin / super admin keeps their own name, position and signature ------------
alter table public.admins
  add column if not exists full_name text,
  add column if not exists position text,
  add column if not exists signature text,
  add column if not exists signature_date timestamptz;

create or replace function public.update_my_profile(p_name text, p_position text, p_signature text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Not allowed'; end if;
  update public.admins set
    full_name = nullif(trim(p_name), ''),
    position = nullif(trim(p_position), ''),
    signature_date = case when p_signature is distinct from signature then
                       case when nullif(p_signature, '') is null then null else now() end
                     else signature_date end,
    signature = nullif(p_signature, '')
  where user_id = auth.uid();
end $$;

-- Employee signature date ----------------------------------------------------------
alter table public.employee_media add column if not exists signature_date timestamptz;
update public.employee_media set signature_date = updated_at where signature is not null and signature_date is null;
create or replace function public.stamp_media_signature() returns trigger
language plpgsql as $$
begin
  if new.signature is distinct from (case when tg_op = 'UPDATE' then old.signature end) then
    new.signature_date := case when new.signature is null then null else now() end;
  end if;
  return new;
end $$;
drop trigger if exists employee_media_stamp on public.employee_media;
create trigger employee_media_stamp before insert or update on public.employee_media
  for each row execute function public.stamp_media_signature();

-- Memo flow: pending (waiting for approval) -> approved (waiting to print) -> printed (waiting for signature) -> signed
alter table public.memos
  add column if not exists issued_by_email text,
  add column if not exists issuer_signed_at timestamptz,
  add column if not exists approved_by_name text,
  add column if not exists approved_by_position text,
  add column if not exists approver_signature text,
  add column if not exists approved_by text,
  add column if not exists approved_at timestamptz,
  add column if not exists review_note text,
  add column if not exists printed_at timestamptz,
  add column if not exists printed_by text,
  add column if not exists signed_marked_by text;
-- Existing memos (from before approvals) count as approved; runs only the first time.
do $$
begin
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'memos' and column_name = 'status') then
    alter table public.memos add column status text not null default 'pending';
    update public.memos set
      status = case when acknowledged_at is not null then 'signed' else 'approved' end,
      issuer_signed_at = coalesce(issuer_signed_at, created_at),
      issued_by_email = coalesce(issued_by_email, created_by);
  end if;
end $$;
alter table public.memos drop constraint if exists memos_status_check;
alter table public.memos add constraint memos_status_check check (status in ('pending', 'rejected', 'approved', 'printed', 'signed'));

create or replace function public.guard_memo_flow() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status is distinct from old.status then
    if old.status = 'pending' and new.status in ('approved', 'rejected') and not public.is_super_admin() then
      raise exception 'Only a super admin can approve or reject memos';
    end if;
    if old.status in ('pending', 'rejected') and new.status in ('printed', 'signed') then
      raise exception 'The memo must be approved first';
    end if;
  end if;
  if (new.approved_by is distinct from old.approved_by or new.approver_signature is distinct from old.approver_signature)
     and not public.is_super_admin() then
    raise exception 'Only a super admin can approve memos';
  end if;
  return new;
end $$;
drop trigger if exists memos_guard on public.memos;
create trigger memos_guard before update on public.memos for each row execute function public.guard_memo_flow();

-- Fingerprint attendance uploads -------------------------------------------------
create table if not exists public.attendance_uploads (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null default public.current_branch() references public.branches (id) on delete cascade,
  file_name text,
  period_start date,
  period_end date,
  employees int not null default 0,
  added int not null default 0,
  skipped int not null default 0,
  notes jsonb not null default '[]',
  uploaded_by text not null default public.current_admin_email(),
  uploaded_at timestamptz not null default now()
);
create index if not exists attendance_uploads_branch_id_uploaded_at_idx on public.attendance_uploads (branch_id, uploaded_at desc);
alter table public.attendance_uploads enable row level security;
drop policy if exists uploads_read on public.attendance_uploads;
create policy uploads_read on public.attendance_uploads for select to authenticated
  using (branch_id = (select public.current_branch()));
drop policy if exists uploads_insert on public.attendance_uploads;
create policy uploads_insert on public.attendance_uploads for insert to authenticated
  with check (public.is_admin() and branch_id = (select public.current_branch()));

-- ===== supabase/migrations/0013_day_rate_overtime.sql =====
-- Day rate (default 480, the Bicol minimum wage from Dec 1 2026), overtime approval, minimum wage earner tax rule.

alter table public.employees add column if not exists daily_rate numeric(10, 2) not null default 480;
update public.employees set daily_rate = case
  when pay_basis = 'hourly' and hourly_rate > 0 then round(hourly_rate * 8, 2)
  when monthly_rate > 0 then round(monthly_rate * 12 / nullif(days_per_year, 0), 2)
  else 480 end;
update public.employees set pay_basis = 'hourly', hourly_rate = round(daily_rate / 8, 4);

alter table public.app_settings
  add column if not exists ot_rate_per_hour numeric(10, 2) not null default 75,
  add column if not exists minimum_wage numeric(10, 2) not null default 480;

create table if not exists public.overtime_requests (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees (id) on delete cascade,
  date date not null,
  time_in time,
  time_out time,
  hours numeric(5, 2) not null,
  rate_per_hour numeric(10, 2), -- null = the standard rate in Settings
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  reviewed_by text,
  reviewed_at timestamptz,
  note text,
  created_at timestamptz not null default now(),
  unique (employee_id, date)
);
alter table public.overtime_requests enable row level security;
drop policy if exists ot_read on public.overtime_requests;
create policy ot_read on public.overtime_requests for select to authenticated using (public.employee_in_branch(employee_id));
drop policy if exists ot_insert on public.overtime_requests;
create policy ot_insert on public.overtime_requests for insert to authenticated
  with check (public.employee_in_branch(employee_id) and status = 'pending');
drop policy if exists ot_update on public.overtime_requests;
create policy ot_update on public.overtime_requests for update to authenticated
  using (public.employee_in_branch(employee_id)) with check (public.employee_in_branch(employee_id));
drop policy if exists ot_delete on public.overtime_requests;
create policy ot_delete on public.overtime_requests for delete to authenticated
  using (public.employee_in_branch(employee_id) and status = 'pending');

-- Only a super admin approves, rejects or changes the rate. Admins' screens may only refresh detected hours of pending OT.
create or replace function public.guard_overtime() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if public.is_super_admin() then return new; end if;
  if old.status <> 'pending' or new.status <> 'pending' or new.rate_per_hour is distinct from old.rate_per_hour
     or new.reviewed_by is distinct from old.reviewed_by then
    raise exception 'Only a super admin can approve overtime';
  end if;
  return new;
end $$;
drop trigger if exists overtime_guard on public.overtime_requests;
create trigger overtime_guard before update on public.overtime_requests for each row execute function public.guard_overtime();

-- Employee approvals now carry the day rate.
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

-- ===== supabase/migrations/0014_shift_late_rules.sql =====
-- 7:30 AM to 5:30 PM shift with 2 unpaid hours (8 paid hours), late fines by tier, undertime per hour.
-- Safe to run more than once.

alter table public.app_settings
  add column if not exists unpaid_break_minutes integer not null default 120,
  add column if not exists late_tiers jsonb not null default
    '[{"from":15,"to":30,"amount":50},{"from":31,"to":60,"amount":100},{"from":61,"to":70,"amount":200}]'::jsonb;

-- Unpaid hours come from Settings for everyone.
create or replace function public.default_break_minutes() returns integer
language sql stable security definer set search_path = public as $$
  select coalesce((select unpaid_break_minutes from public.app_settings limit 1), 120);
$$;

alter table public.employees
  alter column shift_start set default '07:30',
  alter column shift_end set default '17:30',
  alter column break_minutes set default public.default_break_minutes();

-- Employees still on the old 8 to 5 default move to 7:30 to 5:30.
update public.employees set shift_start = '07:30', shift_end = '17:30'
where shift_start = '08:00' and shift_end = '17:00';
update public.employees set break_minutes = public.default_break_minutes()
where break_minutes is distinct from public.default_break_minutes();

create or replace function public.sync_break_minutes() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.unpaid_break_minutes is distinct from old.unpaid_break_minutes then
    update public.employees set break_minutes = new.unpaid_break_minutes
    where break_minutes is distinct from new.unpaid_break_minutes;
  end if;
  return new;
end $$;
drop trigger if exists app_settings_break on public.app_settings;
create trigger app_settings_break after update on public.app_settings
  for each row execute function public.sync_break_minutes();

-- ===== supabase/migrations/0015_lock_employee_branch.sql =====
-- An employee's branch is fixed when they are created. Safe to run more than once.
create or replace function public.lock_employee_branch() returns trigger
language plpgsql as $$
begin
  if new.branch_id is distinct from old.branch_id then
    raise exception 'An employee''s branch can''t be changed. Create the employee in the other branch instead.';
  end if;
  return new;
end $$;
drop trigger if exists employees_lock_branch on public.employees;
create trigger employees_lock_branch before update on public.employees
  for each row execute function public.lock_employee_branch();

-- ===== supabase/migrations/0016_ot_amount_late_from_1.sql =====
-- Overtime: the super admin can set the total OT pay for an entry. Late counts from 1 minute. Safe to run more than once.
alter table public.overtime_requests add column if not exists amount numeric(10, 2); -- null = hours x the standard rate

create or replace function public.guard_overtime() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if public.is_super_admin() then return new; end if;
  if old.status <> 'pending' or new.status <> 'pending' or new.rate_per_hour is distinct from old.rate_per_hour
     or new.amount is distinct from old.amount or new.reviewed_by is distinct from old.reviewed_by then
    raise exception 'Only a super admin can approve overtime';
  end if;
  return new;
end $$;

alter table public.app_settings alter column late_tiers set default
  '[{"from":1,"to":30,"amount":50},{"from":31,"to":60,"amount":100},{"from":61,"to":70,"amount":200}]'::jsonb;
-- Move the first tier from 15 to 1 minute if it is still the old standard.
update public.app_settings
set late_tiers = '[{"from":1,"to":30,"amount":50},{"from":31,"to":60,"amount":100},{"from":61,"to":70,"amount":200}]'::jsonb
where late_tiers = '[{"from":15,"to":30,"amount":50},{"from":31,"to":60,"amount":100},{"from":61,"to":70,"amount":200}]'::jsonb;

-- ===== supabase/migrations/0017_auto_mwe_tax.sql =====
-- Tax exemption now follows the day rate (minimum wage earners, set in Settings); the manual switch is retired.
-- Safe to run more than once.
update public.employees set tax_exempt = false where tax_exempt;

-- ===== supabase/migrations/0018_paper_size.sql =====
-- Paper size for all printing: short (8.5 x 11 in) or long (8.5 x 13 in). Safe to run more than once.
alter table public.app_settings add column if not exists paper_size text not null default 'short';
alter table public.app_settings drop constraint if exists app_settings_paper_size_check;
alter table public.app_settings add constraint app_settings_paper_size_check check (paper_size in ('short', 'long'));

-- ===== supabase/migrations/0019_savings.sql =====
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

-- ===== supabase/migrations/0020_separations.sql =====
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

-- ===== supabase/migrations/0021_holiday_observed.sql =====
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

-- ===== supabase/migrations/0022_rehire.sql =====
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

-- ===== supabase/migrations/0023_final_pay_letters.sql =====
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

-- ===== supabase/migrations/0024_allowance_savings_schedule.sql =====
-- Matching the company's real payroll sheet:
--  * daily allowance per employee (paid per day worked, not taxed)
--  * savings deducted every payday (added to the employee's savings when the payroll is approved)
--  * when SSS, PhilHealth and Pag-IBIG are deducted: on the 30th for the same month, or on the 15th for the
--    previous month (the company's current practice)
-- Safe to run more than once.

alter table public.employees add column if not exists daily_allowance numeric(10, 2) not null default 0;
alter table public.employees add column if not exists savings_per_payday numeric(10, 2) not null default 0;
alter table public.employees drop constraint if exists employees_daily_allowance_check;
alter table public.employees add constraint employees_daily_allowance_check check (daily_allowance >= 0);
alter table public.employees drop constraint if exists employees_savings_per_payday_check;
alter table public.employees add constraint employees_savings_per_payday_check check (savings_per_payday >= 0);

alter table public.app_settings add column if not exists contribution_schedule text not null default 'same_month_30th';
alter table public.app_settings drop constraint if exists app_settings_contribution_schedule_check;
alter table public.app_settings add constraint app_settings_contribution_schedule_check
  check (contribution_schedule in ('same_month_30th', 'prev_month_15th'));

-- 'prior_net_salary': net salary from payrolls made before this system, for the month's contributions.
alter table public.adjustments drop constraint if exists adjustments_kind_check;
alter table public.adjustments add constraint adjustments_kind_check
  check (kind in ('taxable_allowance', 'nontaxable_allowance', 'deduction', 'prior_basic', 'prior_net_salary'));

-- Employee change approvals now also carry the daily allowance and savings per payday.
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
      daily_allowance = r.daily_allowance,
      savings_per_payday = r.savings_per_payday,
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

-- ===== supabase/migrations/0025_multi_department.sql =====
-- Employees can work in more than one department (GSM, PUREFOODS, TAGKAWAYAN).
--  * employees.department stays the main department; employees.departments lists every department they work in.
--  * attendance.department = the department worked that day (empty = main department).
--    department_reviewed = false while an admin still has to confirm the department of an uploaded day
--    (only for employees with more than one department); payroll waits until these are confirmed.
-- Safe to run more than once.

alter table public.employees add column if not exists departments text[] not null default '{}';
update public.employees set departments = array[department]
 where department is not null and (departments is null or cardinality(departments) = 0);

alter table public.attendance add column if not exists department text;
alter table public.attendance add column if not exists department_reviewed boolean not null default true;

-- Employee change approvals now also carry the department list.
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
      daily_allowance = r.daily_allowance,
      savings_per_payday = r.savings_per_payday,
      departments = r.departments,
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
