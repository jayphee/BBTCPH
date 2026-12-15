-- Run this ONLY if you already ran setup.sql before (and update-0005, update-0006). Lets super admins delete employees and payslips.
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
