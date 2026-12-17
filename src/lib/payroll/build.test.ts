import { describe, expect, it } from "vitest";
import { buildPayslip, deductionAmount, payPeriod } from "./index";
import type { Deduction, Employee } from "../types";

const emp = {
  id: "e1", employee_no: "001", last_name: "Cruz", first_name: "Juan", middle_name: "Santos",
  status: "active", daily_rate: 800, days_per_year: 313, rest_day: 0,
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
    // Day rate 800 = 100/hour. Worked regular holiday: +100% premium (800); worked rest day: +30% (240).
    expect(details.basicPay).toBe(1_600);
    expect(details.holidayRestDayPremium).toBe(800 + 240);
    expect(details.absenceDeduction).toBe(0);
    expect(details.deductionItems).toEqual([{ label: "Cash Advance", amount: 1_000, deductionId: "d1" }]);
  });
});

describe("mid-period hire", () => {
  it("pays only days worked from the hire date", () => {
    const row = (date: string) => ({
      employee_id: "e1", date, status: "present" as const, hours_worked: 8, late_minutes: 0, undertime_minutes: 0,
      overtime_hours: 0, night_diff_hours: 0, remarks: null, leave_type: null, time_in: null, time_out: null, break_minutes: null,
    });
    const { details } = buildPayslip({
      employee: { ...emp, hire_date: "2027-01-11" },
      run: { period_start: "2027-01-01", period_end: "2027-01-15", cutoff: 1 },
      holidays: [], attendance: [row("2027-01-08"), row("2027-01-11"), row("2027-01-12")], deductions: [], adjustments: [],
    });
    expect(details.basicPay).toBe(1_600);
  });
});

describe("overtime approval and minimum wage earners", () => {
  const row = (date: string, time_in: string, time_out: string) => ({
    employee_id: "e1", date, status: "present" as const, hours_worked: 8, late_minutes: 0, undertime_minutes: 0,
    overtime_hours: 0, night_diff_hours: 0, remarks: null, leave_type: null, time_in, time_out, break_minutes: null,
  });
  const base = {
    run: { period_start: "2027-01-01", period_end: "2027-01-15", cutoff: 1 as const },
    holidays: [], deductions: [], adjustments: [],
    attendance: [row("2027-01-04", "08:00:00", "19:00:00")],
  };
  const mwe = { ...emp, daily_rate: 480, shift_start: "08:00:00", shift_end: "17:00:00", break_minutes: 60 } as unknown as Employee;
  it("pays only approved overtime, at the approved rate", () => {
    expect(buildPayslip({ ...base, employee: mwe, overtime: [] }).details.overtimePay).toBe(0);
    const d = buildPayslip({ ...base, employee: mwe, overtime: [{ employee_id: "e1", hours: 2, rate: 75 }] }).details;
    expect(d.overtimeHours).toBe(2);
    expect(d.overtimePay).toBe(150);
  });
  it("does not withhold tax on a minimum wage earner's wage and overtime", () => {
    const d = buildPayslip({ ...base, employee: { ...mwe, daily_rate: 480 }, minimumWage: 480,
      overtime: [{ employee_id: "e1", hours: 40, rate: 75 }] }).details;
    expect(d.taxableIncome).toBe(0);
    expect(d.withholdingTax).toBe(0);
    expect(d.sss.employee).toBeGreaterThan(0); // contributions still apply
  });
});

describe("hourly employee with time in / time out", () => {
  it("computes hours from the times and pays unrecorded regular holidays", () => {
    const hourlyEmp = { ...emp, daily_rate: 800, shift_start: "08:00:00", shift_end: "17:00:00", break_minutes: 60 } as unknown as Employee;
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
