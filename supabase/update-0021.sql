-- Safe to run more than once. Run this after update-0020. Adds the holiday "Observed" option.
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
