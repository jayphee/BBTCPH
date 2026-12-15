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
