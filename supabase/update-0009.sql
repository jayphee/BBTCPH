-- Run this ONLY if you already ran setup.sql before (and update-0005 to 0008). Branches (Daet, Legazpi), branch access, user management; closes open sign-up.
-- Branches (Daet, Legazpi), branch-scoped data, and user management by the super admin.

-- Branches -------------------------------------------------------------------
create table public.branches (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  address text not null default '',
  tin text not null default '',
  sort int not null default 0
);
alter table public.branches enable row level security;
create policy branches_read on public.branches for select to authenticated using (public.is_admin());
create policy branches_write on public.branches for all to authenticated
  using (public.is_super_admin()) with check (public.is_super_admin());
insert into public.branches (name, sort) values ('Daet', 1), ('Legazpi', 2) on conflict (name) do nothing;

create or replace function public.first_branch() returns uuid
language sql stable security definer set search_path = public as $$
  select id from public.branches order by sort, name limit 1;
$$;

-- Each admin belongs to one branch. Super admins pick a branch in the app (sent as the x-branch header).
alter table public.admins add column if not exists branch_id uuid references public.branches (id) on delete set null;
update public.admins set branch_id = public.first_branch() where branch_id is null;

create or replace function public.current_branch() returns uuid
language plpgsql stable security definer set search_path = public as $$
declare
  v_role text;
  v_branch uuid;
  v_header text;
begin
  select role, branch_id into v_role, v_branch from public.admins where user_id = auth.uid();
  if v_role is null then return null; end if;
  if v_role = 'super_admin' then
    v_header := nullif(current_setting('request.headers', true), '')::json ->> 'x-branch';
    select id into v_branch from public.branches where id::text = v_header;
    return coalesce(v_branch, public.first_branch());
  end if;
  return v_branch;
end $$;

-- Branch columns -------------------------------------------------------------
alter table public.employees add column if not exists branch_id uuid references public.branches (id);
update public.employees set branch_id = public.first_branch() where branch_id is null;
alter table public.employees alter column branch_id set default public.current_branch(), alter column branch_id set not null;

alter table public.payroll_runs add column if not exists branch_id uuid references public.branches (id);
update public.payroll_runs set branch_id = public.first_branch() where branch_id is null;
alter table public.payroll_runs alter column branch_id set default public.current_branch(), alter column branch_id set not null;
alter table public.payroll_runs drop constraint if exists payroll_runs_period_start_period_end_key;
alter table public.payroll_runs add constraint payroll_runs_branch_period_key unique (branch_id, period_start, period_end);

alter table public.employee_requests add column if not exists branch_id uuid references public.branches (id) on delete cascade;
update public.employee_requests r set branch_id = coalesce((select e.branch_id from public.employees e where e.id = r.employee_id), public.first_branch())
  where branch_id is null;
alter table public.employee_requests alter column branch_id set default public.current_branch(), alter column branch_id set not null;

create or replace function public.employee_in_branch(p_employee uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.employees where id = p_employee and branch_id = public.current_branch());
$$;

create or replace function public.run_in_branch(p_run uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.payroll_runs where id = p_run and branch_id = public.current_branch());
$$;

-- Branch-scoped access ---------------------------------------------------------
drop policy if exists employees_read on public.employees;
drop policy if exists employees_write on public.employees;
create policy employees_read on public.employees for select to authenticated
  using (branch_id = (select public.current_branch()));
create policy employees_write on public.employees for all to authenticated
  using (public.is_super_admin() and branch_id = (select public.current_branch()))
  with check (public.is_super_admin());

drop policy if exists requests_read on public.employee_requests;
drop policy if exists requests_insert on public.employee_requests;
create policy requests_read on public.employee_requests for select to authenticated
  using (branch_id = (select public.current_branch()));
create policy requests_insert on public.employee_requests for insert to authenticated
  with check (public.is_admin() and status = 'pending' and branch_id = (select public.current_branch()));

drop policy if exists runs_read on public.payroll_runs;
drop policy if exists runs_insert on public.payroll_runs;
drop policy if exists runs_update on public.payroll_runs;
drop policy if exists runs_delete on public.payroll_runs;
create policy runs_read on public.payroll_runs for select to authenticated
  using (branch_id = (select public.current_branch()));
create policy runs_insert on public.payroll_runs for insert to authenticated
  with check (public.is_admin() and branch_id = (select public.current_branch()));
create policy runs_update on public.payroll_runs for update to authenticated
  using (branch_id = (select public.current_branch())) with check (branch_id = (select public.current_branch()));
create policy runs_delete on public.payroll_runs for delete to authenticated
  using (branch_id = (select public.current_branch()) and (public.is_super_admin() or status = 'draft'));

do $$
declare t text;
begin
  foreach t in array array['attendance', 'deductions', 'leave_credits'] loop
    execute format('drop policy if exists admin_all on public.%I', t);
    execute format('create policy branch_all on public.%I for all to authenticated
                    using (public.employee_in_branch(employee_id)) with check (public.employee_in_branch(employee_id))', t);
  end loop;
  foreach t in array array['payslips', 'adjustments'] loop
    execute format('drop policy if exists admin_all on public.%I', t);
    execute format('create policy branch_all on public.%I for all to authenticated
                    using (public.run_in_branch(payroll_run_id)) with check (public.run_in_branch(payroll_run_id))', t);
  end loop;
end $$;

drop policy if exists logs_read on public.employee_logs;
create policy logs_read on public.employee_logs for select to authenticated using (public.employee_in_branch(employee_id));

-- Sign-up is closed: the super admin creates users in Settings.
update public.app_settings set open_signup = false;

-- User management (super admin) -------------------------------------------------
create or replace function public.list_app_users()
returns table (user_id uuid, email text, role text, branch_id uuid, confirmed boolean, created_at timestamptz, last_sign_in_at timestamptz)
language sql stable security definer set search_path = public as $$
  select a.user_id, coalesce(a.email, u.email), a.role, a.branch_id, u.email_confirmed_at is not null, a.created_at, u.last_sign_in_at
  from public.admins a join auth.users u on u.id = a.user_id
  where public.is_admin()
  order by a.created_at;
$$;

create or replace function public.create_app_user(p_email text, p_password text, p_role text, p_branch uuid, p_confirm boolean)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_id uuid := gen_random_uuid();
  v_email text := lower(trim(p_email));
begin
  if not public.is_super_admin() then raise exception 'Only a super admin can create users'; end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Enter a valid email address'; end if;
  if length(coalesce(p_password, '')) < 8 then raise exception 'Password must be at least 8 characters'; end if;
  if p_role not in ('admin', 'super_admin') then raise exception 'Unknown role'; end if;
  if exists (select 1 from auth.users where lower(email) = v_email) then raise exception 'A user with that email already exists'; end if;

  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, email_change, email_change_token_new, recovery_token)
  values ('00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', v_email,
    extensions.crypt(p_password, extensions.gen_salt('bf')), case when p_confirm then now() end,
    '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '');
  insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), v_id, v_id::text,
    jsonb_build_object('sub', v_id::text, 'email', v_email, 'email_verified', p_confirm),
    'email', null, now(), now());
  insert into public.admins (user_id, email, role, branch_id)
  values (v_id, v_email, p_role, coalesce(p_branch, public.first_branch()))
  on conflict (user_id) do update set email = excluded.email, role = excluded.role, branch_id = excluded.branch_id;
  return v_id;
end $$;

create or replace function public.confirm_app_user(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_super_admin() then raise exception 'Only a super admin can confirm users'; end if;
  update auth.users set email_confirmed_at = coalesce(email_confirmed_at, now()), updated_at = now() where id = p_user;
end $$;

create or replace function public.set_app_user_password(p_user uuid, p_password text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_super_admin() then raise exception 'Only a super admin can reset passwords'; end if;
  if length(coalesce(p_password, '')) < 8 then raise exception 'Password must be at least 8 characters'; end if;
  update auth.users set encrypted_password = extensions.crypt(p_password, extensions.gen_salt('bf')), updated_at = now()
   where id = p_user;
end $$;

-- New employees from approved requests go to the branch the request was made in.
create or replace function public.review_employee_request(p_id uuid, p_approve boolean, p_note text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  req public.employee_requests;
  r public.employees;
begin
  if not public.is_super_admin() then raise exception 'Only a super admin can approve'; end if;
  select * into req from public.employee_requests where id = p_id and status = 'pending' for update;
  if not found then raise exception 'Request not found or already reviewed'; end if;

  if p_approve then
    perform set_config('app.requested_by', req.requested_by, true);
    if req.kind = 'create' then
      r := jsonb_populate_record(null::public.employees,
             req.data || jsonb_build_object('id', gen_random_uuid(), 'created_at', now(), 'updated_at', now(),
                                            'thirteenth_month_eligible', coalesce((req.data->>'thirteenth_month_eligible')::boolean, true),
                                            'branch_id', req.branch_id));
      insert into public.employees select r.*;
    else
      select * into r from public.employees where id = req.employee_id;
      r := jsonb_populate_record(r, req.data);
      update public.employees set
      employee_no = r.employee_no,
      last_name = r.last_name,
      first_name = r.first_name,
      middle_name = r.middle_name,
      birth_date = r.birth_date,
      gender = r.gender,
      civil_status = r.civil_status,
      address = r.address,
      phone = r.phone,
      email = r.email,
      position = r.position,
      department = r.department,
      hire_date = r.hire_date,
      separation_date = r.separation_date,
      status = r.status,
      pay_basis = r.pay_basis,
      hourly_rate = r.hourly_rate,
      monthly_rate = r.monthly_rate,
      days_per_year = r.days_per_year,
      shift_start = r.shift_start,
      shift_end = r.shift_end,
      break_minutes = r.break_minutes,
      rest_day = r.rest_day,
      tax_exempt = r.tax_exempt,
      no_sss = r.no_sss,
      no_philhealth = r.no_philhealth,
      no_pagibig = r.no_pagibig,
      thirteenth_month_eligible = r.thirteenth_month_eligible,
      sss_no = r.sss_no,
      philhealth_no = r.philhealth_no,
      pagibig_no = r.pagibig_no,
      tin = r.tin,
      bank_name = r.bank_name,
      bank_account_no = r.bank_account_no,
      emergency_contact_name = r.emergency_contact_name,
      emergency_contact_phone = r.emergency_contact_phone,
      notes = r.notes,
      updated_at = now()
      where id = req.employee_id;
    end if;
  end if;

  update public.employee_requests
     set status = case when p_approve then 'approved' else 'rejected' end,
         employee_id = coalesce(employee_id, case when p_approve then r.id end),
         reviewed_by = public.current_admin_email(), reviewed_at = now(), review_note = p_note
   where id = p_id;
  return coalesce(req.employee_id, r.id);
end $$;
