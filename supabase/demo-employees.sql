-- BTTC payroll DEMO: 5 employees in the Daet branch with complete 201 details (add the 2x2 photo and signature in the app).
-- Matches demo-attendance-november-2026.xls and demo-attendance-december-2026.xls (device User IDs 1 to 5).
-- Covers: savings, a resignation in its notice period (final pay hold, cancel), a past termination (Rehire),
-- loans, holidays, overtime, late/undertime, a new hire and 13th month.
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
   'Lito Reyes (father)', '0919-555-0333', 'New hire on Nov 16, 2026 (no payslip for Nov 1-15).'),
  ('4', 'Mendoza', 'Liza', 'Aquino', '1996-01-30', 'Female', 'Married',
   'Purok 6, Brgy. Camambugan, Daet, Camarines Norte', '0920-555-0404', 'liza.mendoza@example.com',
   'Cashier', 'GSM', '2024-03-01', 520.00,
   '34-5000004-4', '01-050000004-4', '1210-5000-0004', '500-000-004-000', 'Landbank', '0000-4444-04',
   'Carlo Mendoza (husband)', '0920-555-0444', 'Resigned: filed Nov 30, 2026, last day Dec 29, 2026 (rendering 30 days).'),
  ('5', 'Garcia', 'Pedro', 'Luna', '1990-05-17', 'Male', 'Single',
   'Brgy. Gahonon, Daet, Camarines Norte', '0921-555-0505', 'pedro.garcia@example.com',
   'Delivery Helper', 'PUREFOODS', '2025-08-01', 480.00,
   '34-5000005-5', '01-050000005-5', '1210-5000-0005', '500-000-005-000', 'GCash', '0921-555-0505',
   'Nena Garcia (sister)', '0921-555-0555', 'Terminated effective Dec 5, 2026 (policy violations).')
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

-- 4) Savings (stored amounts, not deducted from pay). Liza and Pedro get theirs on the final pay.
update public.employees set savings = v.amount
from (values ('1', 2000.00), ('2', 3500.00), ('3', 0.00), ('4', 5000.00), ('5', 1500.00)) as v(no, amount)
where employee_no = v.no and status in ('active', 'inactive') and savings = 0;

-- 5) Separations, already approved by the super admin (uses your saved name and signature from Settings):
--    Liza resigned Nov 30, last day Dec 29 (still rendering, so "Cancel resignation" shows until then; her Dec 30
--    payslip is the FINAL PAY: held, with savings + prorated 13th month). Pedro was terminated effective Dec 5
--    (his Dec 15 payslip is his final pay; the Rehire button shows because the date has passed).
insert into public.separations (employee_id, kind, reason, notice_date, effective_date, status, requested_by, requested_by_name,
  requested_at, reviewed_by, approver_name, approver_position, approver_signature, reviewed_at, savings_at_approval)
select e.id, v.kind, v.reason, v.notice::date, v.eff::date, 'approved', a.email, a.full_name, v.notice::date + time '09:00',
       a.email, a.full_name, a.position, a.signature, v.notice::date + time '10:00', e.savings
from (values
  ('4', 'resigned', 'Moving to Manila with family. Will render 30 days as required.', '2026-11-30', '2026-12-29'),
  ('5', 'terminated', 'Repeated violations of company policy after two written warnings.', '2026-12-05', '2026-12-05')
) as v(no, kind, reason, notice, eff)
join public.employees e on e.employee_no = v.no
cross join lateral (select email, full_name, position, signature from public.admins where role = 'super_admin' order by created_at limit 1) a
where not exists (select 1 from public.separations s where s.employee_id = e.id);

update public.employees e set status = case when s.kind = 'terminated' then 'terminated' else 'separated' end,
       separation_date = s.effective_date, updated_at = now()
from public.separations s
where s.employee_id = e.id and s.status = 'approved' and e.employee_no in ('4', '5') and e.status in ('active', 'inactive');

select employee_no, first_name || ' ' || last_name as name, position, department, daily_rate, hire_date, savings, status, separation_date
from public.employees where employee_no in ('1', '2', '3', '4', '5') order by employee_no;
