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
