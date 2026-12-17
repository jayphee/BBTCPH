-- Safe to run more than once. Run this if you already ran setup.sql before (and update-0005 to 0012). Day rate per employee, overtime approval, OT rate and minimum wage settings.
-- Day rate (default 480, the Bicol minimum wage from Dec 1 2026), overtime approval, minimum wage earner tax rule.

alter table public.employees add column if not exists daily_rate numeric(10, 2) not null default 480;
update public.employees set daily_rate = case
  when pay_basis = 'hourly' and hourly_rate > 0 then round(hourly_rate * 8, 2)
  when monthly_rate > 0 then round(monthly_rate * 12 / nullif(days_per_year, 0), 2)
  else 480 end;
update public.employees set pay_basis = 'hourly', hourly_rate = round(daily_rate / 8, 4);

alter table public.app_settings
  add column if not exists ot_rate_per_hour numeric(10, 2) not null default 75,
  add column if not exists minimum_wage numeric(10, 2) not null default 480;

create table if not exists public.overtime_requests (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees (id) on delete cascade,
  date date not null,
  time_in time,
  time_out time,
  hours numeric(5, 2) not null,
  rate_per_hour numeric(10, 2), -- null = the standard rate in Settings
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  reviewed_by text,
  reviewed_at timestamptz,
  note text,
  created_at timestamptz not null default now(),
  unique (employee_id, date)
);
alter table public.overtime_requests enable row level security;
drop policy if exists ot_read on public.overtime_requests;
create policy ot_read on public.overtime_requests for select to authenticated using (public.employee_in_branch(employee_id));
drop policy if exists ot_insert on public.overtime_requests;
create policy ot_insert on public.overtime_requests for insert to authenticated
  with check (public.employee_in_branch(employee_id) and status = 'pending');
drop policy if exists ot_update on public.overtime_requests;
create policy ot_update on public.overtime_requests for update to authenticated
  using (public.employee_in_branch(employee_id)) with check (public.employee_in_branch(employee_id));
drop policy if exists ot_delete on public.overtime_requests;
create policy ot_delete on public.overtime_requests for delete to authenticated
  using (public.employee_in_branch(employee_id) and status = 'pending');

-- Only a super admin approves, rejects or changes the rate. Admins' screens may only refresh detected hours of pending OT.
create or replace function public.guard_overtime() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if public.is_super_admin() then return new; end if;
  if old.status <> 'pending' or new.status <> 'pending' or new.rate_per_hour is distinct from old.rate_per_hour
     or new.reviewed_by is distinct from old.reviewed_by then
    raise exception 'Only a super admin can approve overtime';
  end if;
  return new;
end $$;
drop trigger if exists overtime_guard on public.overtime_requests;
create trigger overtime_guard before update on public.overtime_requests for each row execute function public.guard_overtime();

-- Employee approvals now carry the day rate.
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
      hourly_rate = round(r.daily_rate / 8, 4),
      daily_rate = r.daily_rate,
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
