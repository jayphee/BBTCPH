-- Safe to run more than once. Run this if you already ran setup.sql before (and update-0005 to 0013). Shift 7:30 to 5:30, unpaid hours, late fines and undertime settings.
-- 7:30 AM to 5:30 PM shift with 2 unpaid hours (8 paid hours), late fines by tier, undertime per hour.
-- Safe to run more than once.

alter table public.app_settings
  add column if not exists unpaid_break_minutes integer not null default 120,
  add column if not exists late_tiers jsonb not null default
    '[{"from":15,"to":30,"amount":50},{"from":31,"to":60,"amount":100},{"from":61,"to":70,"amount":200}]'::jsonb;

-- Unpaid hours come from Settings for everyone.
create or replace function public.default_break_minutes() returns integer
language sql stable security definer set search_path = public as $$
  select coalesce((select unpaid_break_minutes from public.app_settings limit 1), 120);
$$;

alter table public.employees
  alter column shift_start set default '07:30',
  alter column shift_end set default '17:30',
  alter column break_minutes set default public.default_break_minutes();

-- Employees still on the old 8 to 5 default move to 7:30 to 5:30.
update public.employees set shift_start = '07:30', shift_end = '17:30'
where shift_start = '08:00' and shift_end = '17:00';
update public.employees set break_minutes = public.default_break_minutes()
where break_minutes is distinct from public.default_break_minutes();

create or replace function public.sync_break_minutes() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.unpaid_break_minutes is distinct from old.unpaid_break_minutes then
    update public.employees set break_minutes = new.unpaid_break_minutes
    where break_minutes is distinct from new.unpaid_break_minutes;
  end if;
  return new;
end $$;
drop trigger if exists app_settings_break on public.app_settings;
create trigger app_settings_break after update on public.app_settings
  for each row execute function public.sync_break_minutes();
