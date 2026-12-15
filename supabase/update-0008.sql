-- Run this ONLY if you already ran setup.sql before (and update-0005 to 0007). Holiday approvals and automatic 13th month.
-- Holiday approvals, automatic 13th month pay, 13th month eligibility.

alter table public.employees add column thirteenth_month_eligible boolean not null default true;

-- When 13th month pay is added to the regular payroll (default: December, 15th payday).
alter table public.app_settings
  add column thirteenth_month_month smallint not null default 12 check (thirteenth_month_month between 1 and 12),
  add column thirteenth_month_cutoff smallint not null default 1 check (thirteenth_month_cutoff in (1, 2));

-- Holidays: admins read; super admins write. Admins submit requests.
drop policy if exists admin_all on public.holidays;
create policy holidays_read on public.holidays for select to authenticated using (public.is_admin());
create policy holidays_write on public.holidays for all to authenticated
  using (public.is_super_admin()) with check (public.is_super_admin());

create table public.holiday_requests (
  id uuid primary key default gen_random_uuid(),
  action text not null check (action in ('add', 'edit', 'remove')),
  original_date date, -- the holiday being edited or removed
  data jsonb not null default '{}', -- {date, name, type}
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  requested_by text not null default public.current_admin_email(),
  requested_at timestamptz not null default now(),
  reviewed_by text,
  reviewed_at timestamptz,
  review_note text
);
alter table public.holiday_requests enable row level security;
create policy hreq_read on public.holiday_requests for select to authenticated using (public.is_admin());
create policy hreq_insert on public.holiday_requests for insert to authenticated
  with check (public.is_admin() and status = 'pending');
create policy hreq_review on public.holiday_requests for update to authenticated
  using (public.is_super_admin()) with check (public.is_super_admin());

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
      insert into public.holidays (date, name, type)
      values ((req.data->>'date')::date, req.data->>'name', req.data->>'type')
      on conflict (date) do update set name = excluded.name, type = excluded.type;
    end if;
  end if;
  update public.holiday_requests
     set status = case when p_approve then 'approved' else 'rejected' end,
         reviewed_by = public.current_admin_email(), reviewed_at = now(), review_note = p_note
   where id = p_id;
end $$;

-- Employee approvals now include 13th month eligibility.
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
                                            'thirteenth_month_eligible', coalesce((req.data->>'thirteenth_month_eligible')::boolean, true)));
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
