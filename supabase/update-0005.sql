-- Run this ONLY if you already ran setup.sql before. Adds hourly pay and time in / time out.
-- Hourly pay and time in / time out.

alter table public.employees
  add column pay_basis text not null default 'hourly' check (pay_basis in ('hourly', 'monthly')),
  add column hourly_rate numeric(10, 2) not null default 0 check (hourly_rate >= 0),
  add column shift_start time not null default '08:00',
  add column shift_end time not null default '17:00',
  add column break_minutes int not null default 60 check (break_minutes between 0 and 240);
alter table public.employees alter column monthly_rate set default 0;

alter table public.attendance
  add column time_in time,
  add column time_out time,
  add column break_minutes int check (break_minutes between 0 and 240);
