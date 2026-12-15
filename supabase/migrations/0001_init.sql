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
