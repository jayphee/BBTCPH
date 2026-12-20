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
