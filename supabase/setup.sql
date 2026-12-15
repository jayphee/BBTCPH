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
