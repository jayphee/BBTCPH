import { describe, expect, it } from "vitest";
import { buildPayslip, deductionAmount, notEmployedOn, payPeriod } from "./index";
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
      holidays: [{ date: "2027-01-01", name: "New Year", type: "regular", observed: true }],
      attendance: [
        // Jan 1 2027 is a Friday (regular holiday), Jan 3 is a Sunday (rest day)
        { employee_id: "e1", date: "2027-01-01", status: "present", hours_worked: 8, late_minutes: 0, undertime_minutes: 0, overtime_hours: 0, night_diff_hours: 0, remarks: null, leave_type: null, time_in: null, time_out: null, break_minutes: null, department: null, department_reviewed: true },
        { employee_id: "e1", date: "2027-01-03", status: "present", hours_worked: 8, late_minutes: 0, undertime_minutes: 0, overtime_hours: 0, night_diff_hours: 0, remarks: null, leave_type: null, time_in: null, time_out: null, break_minutes: null, department: null, department_reviewed: true },
        { employee_id: "other", date: "2027-01-04", status: "absent", hours_worked: 8, late_minutes: 0, undertime_minutes: 0, overtime_hours: 0, night_diff_hours: 0, remarks: null, leave_type: null, time_in: null, time_out: null, break_minutes: null, department: null, department_reviewed: true },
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
      overtime_hours: 0, night_diff_hours: 0, remarks: null, leave_type: null, time_in: null, time_out: null, break_minutes: null, department: null, department_reviewed: true,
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
    overtime_hours: 0, night_diff_hours: 0, remarks: null, leave_type: null, time_in, time_out, break_minutes: null, department: null, department_reviewed: true,
  });
  const base = {
    run: { period_start: "2027-01-01", period_end: "2027-01-15", cutoff: 1 as const },
    holidays: [], deductions: [], adjustments: [],
    attendance: [row("2027-01-04", "08:00:00", "19:00:00")],
  };
  const mwe = { ...emp, daily_rate: 480, shift_start: "08:00:00", shift_end: "17:00:00", break_minutes: 60 } as unknown as Employee;
  it("pays only approved overtime, at the approved rate", () => {
    expect(buildPayslip({ ...base, employee: mwe, overtime: [] }).details.overtimePay).toBe(0);
    const d = buildPayslip({ ...base, employee: mwe, overtime: [{ employee_id: "e1", hours: 2, amount: 150 }] }).details;
    expect(d.overtimeHours).toBe(2);
    expect(d.overtimePay).toBe(150);
  });
  it("does not withhold tax on a minimum wage earner's wage and overtime", () => {
    const d = buildPayslip({ ...base, employee: { ...mwe, daily_rate: 480 }, minimumWage: 480,
      overtime: [{ employee_id: "e1", hours: 40, amount: 3000 }] }).details;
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
      overtime_hours: 0, night_diff_hours: 0, remarks: null, leave_type: null, time_in, time_out, break_minutes: null, department: null, department_reviewed: true,
    });
    const { details } = buildPayslip({
      employee: hourlyEmp,
      run: { period_start: "2027-01-01", period_end: "2027-01-15", cutoff: 1 },
      holidays: [{ date: "2027-01-01", name: "New Year", type: "regular", observed: true }],
      attendance: [row("2027-01-04", "08:10:00", "19:00:00"), row("2027-01-05", "07:55:00", "17:00:00")],
      deductions: [], adjustments: [],
    });
    expect(details.regularHours).toBe(16);
    expect(details.overtimeHours).toBe(1.75); // 08:10-19:00 less 1h break = 9h50m -> 1h50m OT -> 1.75 in 15-min blocks
    expect(details.basicPay).toBe(1_600 + 800); // 16 hrs + New Year's Day
    expect(details.lateUndertimeMinutes).toBe(10);
  });
});

describe("day rate: late fines and undertime", () => {
  const e = { ...emp, daily_rate: 480, shift_start: "07:30:00", shift_end: "17:30:00", break_minutes: 120 } as unknown as Employee;
  const row = (date: string, time_in: string, time_out: string) => ({
    employee_id: "e1", date, status: "present" as const, hours_worked: 8, late_minutes: 0, undertime_minutes: 0,
    overtime_hours: 0, night_diff_hours: 0, remarks: null, leave_type: null, time_in, time_out, break_minutes: null, department: null, department_reviewed: true,
  });
  const pay = (...att: ReturnType<typeof row>[]) => buildPayslip({
    employee: e, run: { period_start: "2027-01-01", period_end: "2027-01-15", cutoff: 1 },
    holidays: [], deductions: [], adjustments: [], attendance: att, overtime: [],
  }).details;
  it("pays the full day rate for 7:30 to 5:30 with 2 unpaid hours", () => {
    const d = pay(row("2027-01-04", "07:20:00", "17:35:00"));
    expect(d.basicPay).toBe(480);
    expect(d.lateUndertimeDeduction).toBe(0);
    expect(d.grossPay).toBe(480);
  });
  it("fines lateness by tier from the first minute", () => {
    expect(pay(row("2027-01-04", "07:30:00", "17:30:00")).lateUndertimeDeduction).toBe(0); // on time
    expect(pay(row("2027-01-04", "07:31:00", "17:30:00")).lateFines).toBe(50); // 1 min
    expect(pay(row("2027-01-04", "08:00:00", "17:30:00")).lateFines).toBe(50); // 30 min
    expect(pay(row("2027-01-04", "08:01:00", "17:30:00")).lateFines).toBe(100); // 31 min
    const d = pay(row("2027-01-04", "08:40:00", "17:30:00")); // 70 min
    expect(d.lateFines).toBe(200);
    expect(d.undertimeDeduction).toBe(0);
    expect(d.grossPay).toBe(280);
  });
  it("deducts lateness past the last tier per hour", () => {
    const d = pay(row("2027-01-04", "09:30:00", "17:30:00")); // 2 hours late
    expect(d.lateFines).toBe(0);
    expect(d.undertimeHours).toBe(2);
    expect(d.grossPay).toBe(360);
  });
  it("deducts undertime at day rate / 8 per hour", () => {
    const d = pay(row("2027-01-04", "07:30:00", "15:30:00")); // left 2 hours early
    expect(d.undertimeHours).toBe(2);
    expect(d.undertimeDeduction).toBe(120);
    expect(d.grossPay).toBe(360);
  });
});

describe("contributions on the 2nd cutoff only, from the whole month", () => {
  const e = { ...emp, daily_rate: 480, shift_start: "07:30:00", shift_end: "17:30:00", break_minutes: 120 } as unknown as Employee;
  const day = (date: string) => ({
    employee_id: "e1", date, status: "present" as const, hours_worked: 8, late_minutes: 0, undertime_minutes: 0,
    overtime_hours: 0, night_diff_hours: 0, remarks: null, leave_type: null, time_in: "07:30:00", time_out: "17:30:00", break_minutes: null, department: null, department_reviewed: true,
  });
  const base = { employee: e, holidays: [], deductions: [], adjustments: [], overtime: [] };
  it("takes nothing on the 1st cutoff", () => {
    const d = buildPayslip({ ...base, run: { period_start: "2027-01-01", period_end: "2027-01-15", cutoff: 1 },
      attendance: [day("2027-01-04")], prior: new Map() }).details;
    expect(d.sss.employee + d.philhealth.employee + d.pagibig.employee).toBe(0);
    expect(d.contributionBase).toBe(0);
  });
  it("takes the month's contributions on a final payslip that falls on the 1st cutoff", () => {
    const leaving = { ...e, status: "terminated", separation_date: "2027-01-05" } as typeof e;
    const d = buildPayslip({ ...base, employee: leaving, run: { period_start: "2027-01-01", period_end: "2027-01-15", cutoff: 1 },
      attendance: [day("2027-01-04"), day("2027-01-05")], prior: new Map() }).details;
    expect(d.contributionBase).toBe(960);
    expect(d.sss.employee).toBeGreaterThan(0);
    expect(d.philhealth.employee).toBe(250); // floor
  });
  it("takes the full month on the 2nd cutoff, based on both cutoffs' net salary", () => {
    const d = buildPayslip({ ...base, run: { period_start: "2027-01-16", period_end: "2027-01-31", cutoff: 2 },
      attendance: [day("2027-01-18")], prior: new Map([["e1", { netSalary: 6_240, taxable: 6_240 }]]) }).details;
    expect(d.contributionBase).toBe(6_720); // 6,240 + 480
    expect(d.sss.employee).toBe(325); // MSC 6,500 x 5%
    expect(d.philhealth.employee).toBe(250); // 10,000 floor x 5% / 2
    expect(d.pagibig.employee).toBe(134.4); // 6,720 x 2%
  });
  it("subtracts late and undertime from the net salary used as the base", () => {
    const late = { ...day("2027-01-18"), time_in: "07:45:00", time_out: "16:30:00" }; // late 15 min (P50), 1 hr short (P60)
    const d = buildPayslip({ ...base, run: { period_start: "2027-01-16", period_end: "2027-01-31", cutoff: 2 },
      attendance: [late], prior: new Map([["e1", { netSalary: 6_240, taxable: 6_240 }]]) }).details;
    expect(d.lateUndertimeDeduction).toBe(110);
    expect(d.contributionBase).toBe(6_610); // 6,240 + 480 - 110
  });
  it("withholds tax on the 2nd cutoff from the whole month, monthly table", () => {
    const rich = { ...e, daily_rate: 2_000 } as unknown as Employee;
    const days = ["2027-01-18", "2027-01-19", "2027-01-20", "2027-01-21", "2027-01-22", "2027-01-25", "2027-01-26",
      "2027-01-27", "2027-01-28", "2027-01-29", "2027-01-30"].map(day); // 11 days x 2,000 = 22,000
    const first = buildPayslip({ ...base, employee: rich, run: { period_start: "2027-01-01", period_end: "2027-01-15", cutoff: 1 },
      attendance: [day("2027-01-05")], prior: new Map() }).details;
    expect(first.withholdingTax).toBe(0);
    const d = buildPayslip({ ...base, employee: rich, run: { period_start: "2027-01-16", period_end: "2027-01-31", cutoff: 2 },
      attendance: days, prior: new Map([["e1", { netSalary: 20_000, taxable: 20_000 }]]) }).details;
    const ee = d.sss.employee + d.philhealth.employee + d.pagibig.employee;
    expect(d.taxableIncome).toBeCloseTo(42_000 - ee, 2);
    // Monthly table: 1,875 + 20% over 33,333
    expect(d.withholdingTax).toBeCloseTo(1_875 + (42_000 - ee - 33_333) * 0.2, 2);
  });
});

describe("final pay of a terminated employee", () => {
  const e = { ...emp, daily_rate: 480, shift_start: "07:30:00", shift_end: "17:30:00", break_minutes: 120,
    status: "terminated", separation_date: "2027-01-20", savings: 3_000 } as unknown as Employee;
  const day = (date: string) => ({
    employee_id: "e1", date, status: "present" as const, hours_worked: 8, late_minutes: 0, undertime_minutes: 0,
    overtime_hours: 0, night_diff_hours: 0, remarks: null, leave_type: null, time_in: "07:30:00", time_out: "17:30:00", break_minutes: null, department: null, department_reviewed: true,
  });
  const base = { employee: e, holidays: [], deductions: [], adjustments: [], overtime: [] };
  it("pays only up to the effective date and releases the whole savings", () => {
    const d = buildPayslip({ ...base, run: { period_start: "2027-01-16", period_end: "2027-01-31", cutoff: 2 },
      attendance: [day("2027-01-18"), day("2027-01-19"), day("2027-01-20"), day("2027-01-21")] }).details;
    expect(d.basicPay).toBe(1_440); // 3 days; Jan 21 is after the effective date
    expect(d.nonTaxableAllowanceItems).toEqual([{ label: "Savings (final release)", amount: 3_000, savingsRelease: true }]);
  });
  it("does not release savings on a payslip before the effective date", () => {
    const d = buildPayslip({ ...base, run: { period_start: "2027-01-01", period_end: "2027-01-15", cutoff: 1 },
      attendance: [day("2027-01-05")] }).details;
    expect(d.nonTaxableAllowanceItems).toEqual([]);
  });
});


describe("notEmployedOn (rehire break)", () => {
  const e = { hire_date: "2026-01-05", separation_date: null, previous_separation_date: "2026-12-22", rehire_date: "2027-01-05" };
  it("is employed up to the old separation date and from the rehire date", () => {
    expect(notEmployedOn(e, "2026-12-22")).toBe(false);
    expect(notEmployedOn(e, "2027-01-05")).toBe(false);
  });
  it("is not employed in between or before hire", () => {
    expect(notEmployedOn(e, "2026-12-23")).toBe(true);
    expect(notEmployedOn(e, "2027-01-04")).toBe(true);
    expect(notEmployedOn(e, "2026-01-04")).toBe(true);
  });
});

describe("department breakdown", () => {
  it("splits pay by the department of each day and per-person amounts by share", () => {
    const e = { ...emp, shift_start: "07:30", shift_end: "17:30", break_minutes: 120, department: "GSM", departments: ["GSM", "PUREFOODS"], daily_allowance: 20 } as Employee;
    const day = (date: string, department: string | null, time_in = "07:30:00") => ({
      employee_id: e.id, date, status: "present" as const, hours_worked: 8, late_minutes: 0, undertime_minutes: 0,
      overtime_hours: 0, night_diff_hours: 0, remarks: null, leave_type: null, time_in, time_out: "17:30:00", break_minutes: null,
      department, department_reviewed: true,
    });
    const { details } = buildPayslip({
      employee: e, run: { period_start: "2026-12-01", period_end: "2026-12-15", cutoff: 1 },
      attendance: [day("2026-12-01", null), day("2026-12-02", "PUREFOODS", "07:50:00"), day("2026-12-03", "PUREFOODS")],
      holidays: [], deductions: [], adjustments: [], overtime: [],
    });
    const d = details.departments!;
    expect(d.map((x) => x.department)).toEqual(["GSM", "PUREFOODS"]);
    expect(d.find((x) => x.department === "PUREFOODS")!.days).toBe(2);
    expect(d.find((x) => x.department === "GSM")!.days).toBe(1);
    const sum = (k: "grossPay" | "netPay" | "lateUndertimeDeduction" | "nonTaxableAllowances") => Math.round(d.reduce((t, x) => t + x[k], 0) * 100) / 100;
    expect(sum("grossPay")).toBe(details.grossPay);
    expect(sum("netPay")).toBe(details.netPay);
    expect(sum("lateUndertimeDeduction")).toBe(details.lateUndertimeDeduction);
    expect(sum("nonTaxableAllowances")).toBe(details.nonTaxableAllowances);
    expect(d.find((x) => x.department === "PUREFOODS")!.lateUndertimeDeduction).toBeGreaterThan(0);
    expect(d.find((x) => x.department === "PUREFOODS")!.nonTaxableAllowances).toBe(40);
  });
});
