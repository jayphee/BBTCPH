-- Adds 3 TEST employees to the Legazpi branch, matching test-3-employees-dec1-15.xls (device User IDs 1, 2, 3).
-- Shift 7:30 AM to 5:30 PM, rest day Sunday. Safe to run more than once (skips employee numbers that already exist).
-- Remove them later with reset-test-data.sql.
insert into public.employees
  (employee_no, last_name, first_name, position, department, hire_date, status, daily_rate, hourly_rate, pay_basis,
   shift_start, shift_end, rest_day, branch_id)
select v.no, v.last_name, v.first_name, v.position, v.department, date '2026-01-05', 'active', v.rate, round(v.rate / 8, 4), 'hourly',
       '07:30', '17:30', 0, (select id from public.branches where name = 'Legazpi' limit 1)
from (values
  ('1', 'Test', 'JP', 'Sales Driver', 'GSM', 480.00),
  ('2', 'Test', 'Two', 'Warehouse Lead', 'PUREFOODS', 520.00),
  ('3', 'Test', 'Three', 'Helper', 'TAGKAWAYAN', 480.00)
) as v(no, last_name, first_name, position, department, rate)
on conflict (employee_no) do nothing;

select employee_no, first_name, last_name, daily_rate, department from public.employees
where employee_no in ('1', '2', '3') order by employee_no;
