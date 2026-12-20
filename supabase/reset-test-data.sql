-- BTTC payroll: HARD DELETE all test records so you can test from scratch.
-- This cannot be undone. Safe to run more than once.
-- KEEPS: user accounts (logins, roles, branch, saved name and signature), branches
--        (address, TIN), holidays, and Settings (rates, OT rate, minimum wage, 13th month payday).
-- DELETES: employees and their 201 photos/signatures, attendance, fingerprint upload history,
--          overtime, leave credits, loans and deductions, adjustments, payroll runs and payslips,
--          memos, employee and holiday approval requests, change history, deletion log.
truncate table
  public.payslips,
  public.payroll_runs,
  public.adjustments,
  public.deductions,
  public.overtime_requests,
  public.attendance,
  public.attendance_uploads,
  public.leave_credits,
  public.memos,
  public.separations,
  public.employee_media,
  public.employee_logs,
  public.employee_requests,
  public.holiday_requests,
  public.deletion_log,
  public.employees
restart identity cascade;

-- What is left (all record counts should be 0):
select
  (select count(*) from public.employees) as employees,
  (select count(*) from public.attendance) as attendance,
  (select count(*) from public.payroll_runs) as payroll_runs,
  (select count(*) from public.memos) as memos,
  (select count(*) from public.admins) as user_accounts_kept,
  (select count(*) from public.holidays) as holidays_kept;
