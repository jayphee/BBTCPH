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
