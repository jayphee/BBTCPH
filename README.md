# BTTC Payroll

Payroll and employee records for a small Philippine business: attendance, loans and deductions,
semi-monthly payroll (15th and 30th), SSS / PhilHealth / Pag-IBIG / withholding tax, and printable payslips.

Built with Next.js (App Router) and Supabase (Postgres + login). Runs free on Vercel + Supabase.

## How the pay is computed

All rules live in `src/lib/payroll/` and are covered by tests (`npm test`).

- **Monthly-rated, paid semi-monthly.** Each payday gets half the monthly rate. Daily rate = monthly × 12 ÷ work
  days per year (313 for a 6-day week, 261 for a 5-day week, 365 if paid every day). Hourly = daily ÷ 8.
- **Absences** on ordinary working days deduct one daily rate. Holidays and rest days are never deducted.
- **Late and undertime** deduct per minute.
- **Premiums** (DOLE rates): rest day or special day worked 130%, special day on rest day 150%, regular holiday 200%,
  regular holiday on rest day 260%, double holiday 300%. Overtime adds 25% or 30% on top of the day's rate.
  Night differential is 10%. Monthly pay already covers holidays at 100%, so only the difference is added.
- **SSS** (2025 schedule): 15% of the Monthly Salary Credit (₱5,000 to ₱35,000), employee 5%, employer 10%, plus EC
  (₱10, or ₱30 from MSC ₱15,000).
- **PhilHealth**: 5% of monthly basic (floor ₱10,000, ceiling ₱100,000), split 50/50.
- **Pag-IBIG**: 2% each on up to ₱10,000 (employee 1% if earning ₱1,500 or less).
- Contributions are computed on the monthly rate and split half per payday.
- **Withholding tax**: BIR semi-monthly table (TRAIN, 2023 onward) on gross minus non-taxable allowances and employee
  contributions. Tick "tax exempt" for minimum wage earners.

- **Mid-period hires and separations**: working days before the hire date or after the separation date are deducted
  at the daily rate, and contributions are reduced in proportion.
- **13th month pay** (PD 851): total basic salary earned in the year (after absences and lates, without overtime,
  premiums or allowances) ÷ 12. Up to ₱90,000 is tax-free; any excess is shown as taxable for the year-end adjustment.
  For months paid before this system, add each employee's earlier basic salary inside the 13th month run.
- **Leave**: credits per employee per year (SIL, vacation, sick, other). Marking a day as paid leave in Attendance uses
  one day. "Give 5 days SIL" grants service incentive leave to everyone with a year of service.

Rates are in `src/lib/payroll/rates.ts`. When an agency changes its rates, update that file and the tests.

## Setup

1. Create a free project at [supabase.com](https://supabase.com).
2. In the Supabase SQL editor, run each file in `supabase/migrations/` in order (0001 to 0004).
   **Demo mode:** 0004 lets anyone sign up on the site and become an admin. Before entering real payroll data, run
   `update app_settings set open_signup = false;` and delete demo accounts under Authentication > Users.
3. In Supabase > Authentication > Users, add a user (email + password) for each admin. Then, in the SQL editor:
   ```sql
   insert into admins select id from auth.users where email = 'owner@example.com';
   ```
   Also turn off "Allow new users to sign up" under Authentication > Sign In / Providers.
4. Copy `.env.example` to `.env.local` and fill in the project URL and publishable key
   (Supabase > Project Settings > API).
5. `npm install`, then `npm run dev`, and open http://localhost:3000.

## Deploy to Vercel

Import the GitHub repo at [vercel.com/new](https://vercel.com/new), add the same three environment variables, and deploy.

## Using it

1. **Employees**: add each employee with monthly rate, rest day and government numbers.
2. **Attendance**: open a day and record only what is different (absent, late, overtime, worked on a holiday or rest day).
3. **Loans & deductions**: add cash advances or SSS/Pag-IBIG loans; they are deducted each payday until paid.
4. **Payroll**: pick the month and payday and click Generate. Add one-time allowances or deductions, check the totals,
   then **Print all payslips** (two per A4 page) or **Print** a single employee. Click **Finalize and lock** when done;
   this freezes the payslips and reduces loan balances.
5. **13th month pay**: on the Payroll page, pick the year and click Generate 13th month pay (pay by December 24).
6. **Leave**: set each employee's leave credits for the year; mark leave days in Attendance.
7. **Holidays**: add Eid'l Fitr, Eid'l Adha and local holidays when they are proclaimed.

## Local development with a local database

`npx supabase start` runs a local Supabase in Docker and applies the migrations.

## Not covered yet

BIR Form 2316 and the year-end tax adjustment, and cash conversion of unused leave (add it as a one-time earning).
