-- Run this ONLY if you already ran setup.sql before (and update-0005 to 0009). Email invites instead of admin-set passwords, auto logout setting.
-- Email invites instead of admin-set passwords, self-confirm after setting a password, idle logout setting.

alter table public.app_settings
  add column if not exists idle_logout_minutes int not null default 5 check (idle_logout_minutes between 1 and 480);

-- Only super admins see the user list.
create or replace function public.list_app_users()
returns table (user_id uuid, email text, role text, branch_id uuid, confirmed boolean, created_at timestamptz, last_sign_in_at timestamptz)
language sql stable security definer set search_path = public as $$
  select a.user_id, coalesce(a.email, u.email), a.role, a.branch_id, u.email_confirmed_at is not null, a.created_at, u.last_sign_in_at
  from public.admins a join auth.users u on u.id = a.user_id
  where public.is_super_admin()
  order by a.created_at;
$$;

-- New users get a random password they never see; the app then emails them a link to set their own.
drop function if exists public.create_app_user(text, text, text, uuid, boolean);
drop function if exists public.set_app_user_password(uuid, text);

create or replace function public.create_app_user(p_email text, p_role text, p_branch uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_id uuid := gen_random_uuid();
  v_email text := lower(trim(p_email));
begin
  if not public.is_super_admin() then raise exception 'Only a super admin can create users'; end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Enter a valid email address'; end if;
  if p_role not in ('admin', 'super_admin') then raise exception 'Unknown role'; end if;
  if exists (select 1 from auth.users where lower(email) = v_email) then raise exception 'A user with that email already exists'; end if;

  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, email_change, email_change_token_new, recovery_token)
  values ('00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', v_email,
    extensions.crypt(encode(extensions.gen_random_bytes(24), 'base64'), extensions.gen_salt('bf')), null,
    '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '');
  insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), v_id, v_id::text,
    jsonb_build_object('sub', v_id::text, 'email', v_email, 'email_verified', false),
    'email', null, now(), now());
  insert into public.admins (user_id, email, role, branch_id)
  values (v_id, v_email, p_role, coalesce(p_branch, public.first_branch()))
  on conflict (user_id) do update set email = excluded.email, role = excluded.role, branch_id = excluded.branch_id;
  return v_id;
end $$;

-- Opening the emailed link proves the user owns the address, so they may confirm it themselves.
create or replace function public.confirm_own_email() returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  update auth.users set email_confirmed_at = coalesce(email_confirmed_at, now()), updated_at = now() where id = auth.uid();
  update auth.identities set identity_data = identity_data || '{"email_verified": true}'
   where user_id = auth.uid() and provider = 'email';
end $$;
