-- Safe to run more than once. Run this after update-0015. Total OT amount per entry, late from 1 minute.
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
