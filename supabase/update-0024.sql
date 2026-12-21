-- Run in the Supabase SQL editor (after update-0019 to 0023).
-- Matching the company's real payroll sheet:
--  * daily allowance per employee (paid per day worked, not taxed)
--  * savings deducted every payday (added to the employee's savings when the payroll is approved)
--  * when SSS, PhilHealth and Pag-IBIG are deducted: on the 30th for the same month, or on the 15th for the
--    previous month (the company's current practice)
-- Safe to run more than once.

alter table public.employees add column if not exists daily_allowance numeric(10, 2) not null default 0;
alter table public.employees add column if not exists savings_per_payday numeric(10, 2) not null default 0;
alter table public.employees drop constraint if exists employees_daily_allowance_check;
alter table public.employees add constraint employees_daily_allowance_check check (daily_allowance >= 0);
alter table public.employees drop constraint if exists employees_savings_per_payday_check;
alter table public.employees add constraint employees_savings_per_payday_check check (savings_per_payday >= 0);

alter table public.app_settings add column if not exists contribution_schedule text not null default 'same_month_30th';
alter table public.app_settings drop constraint if exists app_settings_contribution_schedule_check;
alter table public.app_settings add constraint app_settings_contribution_schedule_check
  check (contribution_schedule in ('same_month_30th', 'prev_month_15th'));

-- 'prior_net_salary': net salary from payrolls made before this system, for the month's contributions.
alter table public.adjustments drop constraint if exists adjustments_kind_check;
alter table public.adjustments add constraint adjustments_kind_check
  check (kind in ('taxable_allowance', 'nontaxable_allowance', 'deduction', 'prior_basic', 'prior_net_salary'));

-- Employee change approvals now also carry the daily allowance and savings per payday.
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
      savings = r.savings,
      daily_allowance = r.daily_allowance,
      savings_per_payday = r.savings_per_payday,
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
