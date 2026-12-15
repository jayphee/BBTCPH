import { describe, expect, it } from "vitest";
import { buildPayslip, deductionAmount, payPeriod } from "./index";
import type { Deduction, Employee } from "../types";

const emp = {
  id: "e1", employee_no: "001", last_name: "Cruz", first_name: "Juan", middle_name: "Santos",
  status: "active", monthly_rate: 26_100, days_per_year: 261, rest_day: 0,
  tax_exempt: false, no_sss: false, no_philhealth: false, no_pagibig: false,
  hire_date: "2020-01-01", separation_date: null,
} as unknown as Employee;

const ded = (o: Partial<Deduction>): Deduction => ({
  id: "d1", employee_id: "e1", type: "Cash Advance", description: null, amount_per_payday: 1_000,
  total_amount: 2_500, balance: 2_500, start_date: "2026-01-01", active: true, ...o,
});

describe("payPeriod", () => {
  it("handles February and 31-day months", () => {
    expect(payPeriod(2027, 2, 2)).toEqual({ start: "2027-02-16", end: "2027-02-28", payDate: "2027-02-28" });
    expect(payPeriod(2027, 1, 2)).toEqual({ start: "2027-01-16", end: "2027-01-31", payDate: "2027-01-30" });
    expect(payPeriod(2027, 1, 1)).toEqual({ start: "2027-01-01", end: "2027-01-15", payDate: "2027-01-15" });
  });
});

describe("deductionAmount", () => {
  it("never takes more than the remaining balance", () => {
    expect(deductionAmount(ded({ balance: 500 }))).toBe(500);
    expect(deductionAmount(ded({ balance: null }))).toBe(1_000);
  });
});

describe("buildPayslip", () => {
  it("uses the holiday calendar and the employee's rest day", () => {
    const { details, snapshot } = buildPayslip({
      employee: emp,
      run: { period_start: "2027-01-01", period_end: "2027-01-15", cutoff: 1 },
      holidays: [{ date: "2027-01-01", name: "New Year", type: "regular" }],
      attendance: [
        // Jan 1 2027 is a Friday (regular holiday), Jan 3 is a Sunday (rest day)
        { employee_id: "e1", date: "2027-01-01", status: "present", hours_worked: 8, late_minutes: 0, undertime_minutes: 0, overtime_hours: 0, night_diff_hours: 0, remarks: null, leave_type: null, time_in: null, time_out: null, break_minutes: null },
        { employee_id: "e1", date: "2027-01-03", status: "present", hours_worked: 8, late_minutes: 0, undertime_minutes: 0, overtime_hours: 0, night_diff_hours: 0, remarks: null, leave_type: null, time_in: null, time_out: null, break_minutes: null },
        { employee_id: "other", date: "2027-01-04", status: "absent", hours_worked: 8, late_minutes: 0, undertime_minutes: 0, overtime_hours: 0, night_diff_hours: 0, remarks: null, leave_type: null, time_in: null, time_out: null, break_minutes: null },
      ],
      deductions: [ded({}), ded({ id: "d2", start_date: "2027-02-01" })],
      adjustments: [],
    });
    expect(snapshot.name).toBe("Cruz, Juan S.");
    expect(details.holidayRestDayPremium).toBe(1_200 + 1_560);
    expect(details.absenceDeduction).toBe(0);
    expect(details.deductionItems).toEqual([{ label: "Cash Advance", amount: 1_000, deductionId: "d1" }]);
  });
});

describe("proration", () => {
  it("deducts working days before the hire date and scales contributions", () => {
    const { details } = buildPayslip({
      employee: { ...emp, hire_date: "2027-01-11" }, // Monday; Jan 1-10 has 8 non-Sunday days
      run: { period_start: "2027-01-01", period_end: "2027-01-15", cutoff: 1 },
      holidays: [], attendance: [], deductions: [], adjustments: [],
    });
    expect(details.notEmployedDays).toBe(8);
    expect(details.notEmployedDeduction).toBe(9_600);
    expect(details.basicEarned).toBe(3_450);
    // base = 26,100 x 3,450/13,050 = 6,900 -> MSC 7,000 -> 350 / 2
    expect(details.sss.employee).toBe(175);
  });
});

describe("hourly employee with time in / time out", () => {
  it("computes hours from the times and pays unrecorded regular holidays", () => {
    const hourlyEmp = { ...emp, pay_basis: "hourly", hourly_rate: 100, shift_start: "08:00:00", shift_end: "17:00:00", break_minutes: 60 } as unknown as Employee;
    const row = (date: string, time_in: string, time_out: string) => ({
      employee_id: "e1", date, status: "present" as const, hours_worked: 8, late_minutes: 0, undertime_minutes: 0,
      overtime_hours: 0, night_diff_hours: 0, remarks: null, leave_type: null, time_in, time_out, break_minutes: null,
    });
    const { details } = buildPayslip({
      employee: hourlyEmp,
      run: { period_start: "2027-01-01", period_end: "2027-01-15", cutoff: 1 },
      holidays: [{ date: "2027-01-01", name: "New Year", type: "regular" }],
      attendance: [row("2027-01-04", "08:10:00", "19:00:00"), row("2027-01-05", "07:55:00", "17:00:00")],
      deductions: [], adjustments: [],
    });
    expect(details.regularHours).toBe(16);
    expect(details.overtimeHours).toBe(1.75); // 08:10-19:00 less 1h break = 9h50m -> 1h50m OT -> 1.75 in 15-min blocks
    expect(details.basicPay).toBe(1_600 + 800); // 16 hrs + New Year's Day
    expect(details.lateUndertimeMinutes).toBe(10);
  });
});
