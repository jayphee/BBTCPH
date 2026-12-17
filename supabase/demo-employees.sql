-- BTTC payroll DEMO: 3 employees in the Daet branch with complete 201 details (add the 2x2 photo and signature in the app).
-- Matches demo-attendance-november-2026.xls and demo-attendance-december-2026.xls (device User IDs 1, 2, 3).
-- All names and ID numbers are made up. Safe to run more than once (skips anything that already exists).
-- Run reset-test-data.sql first for a clean start.

-- 1) Employees
insert into public.employees
  (employee_no, last_name, first_name, middle_name, birth_date, gender, civil_status, address, phone, email,
   position, department, hire_date, status, daily_rate, hourly_rate, pay_basis, shift_start, shift_end, rest_day,
   thirteenth_month_eligible, sss_no, philhealth_no, pagibig_no, tin, bank_name, bank_account_no,
   emergency_contact_name, emergency_contact_phone, notes, branch_id)
select v.no, v.ln, v.fn, v.mn, v.bd::date, v.g, v.cs, v.addr, v.ph, v.em,
       v.pos, v.dept, v.hd::date, 'active', v.rate, round(v.rate / 8, 2), 'hourly', '07:30', '17:30', 0,
       true, v.sss, v.phic, v.hdmf, v.tin, v.bank, v.acct, v.ecn, v.ecp, v.notes,
       (select id from public.branches where name = 'Daet' limit 1)
from (values
  ('1', 'Dela Cruz', 'Juan Miguel', 'Ramos', '1994-03-12', 'Male', 'Married',
   'Purok 3, Brgy. Lag-on, Daet, Camarines Norte', '0917-555-0101', 'juan.delacruz@example.com',
   'Sales Driver', 'GSM', '2023-06-01', 480.00,
   '34-5000001-1', '01-050000001-1', '1210-5000-0001', '500-000-001-000', 'Landbank', '0000-1111-01',
   'Ana Dela Cruz (wife)', '0917-555-0111', 'Delivery route: Daet - Labo - Vinzons. Has a cash advance (P500 per payday).'),
  ('2', 'Santos', 'Maria Lourdes', 'Villanueva', '1988-09-25', 'Female', 'Single',
   'Blk 4 Lot 12, Brgy. Bagasbas, Daet, Camarines Norte', '0918-555-0202', 'malou.santos@example.com',
   'Warehouse Supervisor', 'PUREFOODS', '2021-02-15', 1000.00,
   '34-5000002-2', '01-050000002-2', '1210-5000-0002', '500-000-002-000', 'BDO', '0000-2222-02',
   'Rosa Santos (mother)', '0918-555-0222', 'Above minimum wage, so withholding tax applies.'),
  ('3', 'Reyes', 'Ramon', 'Bautista', '2002-07-08', 'Male', 'Single',
   'Zone 1, Brgy. Talisay, Talisay, Camarines Norte', '0919-555-0303', 'ramon.reyes@example.com',
   'Helper', 'TAGKAWAYAN', '2026-11-16', 480.00,
   '34-5000003-3', '01-050000003-3', '1210-5000-0003', '500-000-003-000', 'GCash', '0919-555-0303',
   'Lito Reyes (father)', '0919-555-0333', 'New hire on Nov 16, 2026 (no payslip for Nov 1-15).')
) as v(no, ln, fn, mn, bd, g, cs, addr, ph, em, pos, dept, hd, rate, sss, phic, hdmf, tin, bank, acct, ecn, ecp, notes)
on conflict (employee_no) do nothing;

-- 2) Loans: #1 cash advance P2,000 at P500 per payday (fully paid on the Dec 30 payday);
--    #2 SSS salary loan P18,000 at P750 per payday. Both start Nov 1, 2026.
insert into public.deductions (employee_id, type, description, amount_per_payday, total_amount, balance, start_date, active)
select e.id, v.type, v.description, v.per, v.total, v.total, date '2026-11-01', true
from (values
  ('1', 'Cash Advance', 'Cash advance (Oct 2026)', 500.00, 2000.00),
  ('2', 'SSS Salary Loan', 'SSS salary loan', 750.00, 18000.00)
) as v(no, type, description, per, total)
join public.employees e on e.employee_no = v.no
where not exists (select 1 from public.deductions d where d.employee_id = e.id);

-- 3) Holidays the demo needs (kept as they are if already in your list).
insert into public.holidays (date, name, type) values
  ('2026-11-30', 'Bonifacio Day', 'regular'),
  ('2026-12-08', 'Feast of the Immaculate Conception', 'special'),
  ('2026-12-24', 'Christmas Eve', 'special'),
  ('2026-12-25', 'Christmas Day', 'regular'),
  ('2026-12-30', 'Rizal Day', 'regular'),
  ('2026-12-31', 'Last Day of the Year', 'special')
on conflict (date) do nothing;

select employee_no, first_name || ' ' || last_name as name, position, department, daily_rate, hire_date
from public.employees where employee_no in ('1', '2', '3') order by employee_no;
