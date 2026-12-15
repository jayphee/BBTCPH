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
