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
