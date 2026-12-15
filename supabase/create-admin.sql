-- Creates a confirmed login and makes it an admin. Change the email, password and role (admin or super_admin) below.
do $$
declare
  v_email text := 'you@example.com';
  v_password text := 'change-me-123';
  v_role text := 'super_admin';
  v_id uuid := gen_random_uuid();
begin
  if exists (select 1 from auth.users where email = v_email) then
    -- Account already exists (e.g. from a sign-up attempt): confirm it and reset its password.
    update auth.users
       set encrypted_password = extensions.crypt(v_password, extensions.gen_salt('bf')),
           email_confirmed_at = coalesce(email_confirmed_at, now()),
           updated_at = now()
     where email = v_email
     returning id into v_id;
  else
    insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
      confirmation_token, email_change, email_change_token_new, recovery_token)
    values ('00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', v_email,
      extensions.crypt(v_password, extensions.gen_salt('bf')), now(),
      '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '');
    insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    values (gen_random_uuid(), v_id, v_id::text,
      jsonb_build_object('sub', v_id::text, 'email', v_email, 'email_verified', true),
      'email', now(), now(), now());
  end if;
  insert into public.admins (user_id, email, role) values (v_id, v_email, v_role)
    on conflict (user_id) do update set email = excluded.email, role = excluded.role;
end $$;
