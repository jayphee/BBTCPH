import { describe, expect, it } from "vitest";
import {
  computePayslip,
  cutoffShare,
  pagibig,
  philhealth,
  sss,
  sssMsc,
  withholdingTaxSemiMonthly,
} from "./index";

describe("SSS (2025 schedule)", () => {
  it("uses the 5,000 minimum MSC", () => {
    expect(sss(4_000)).toEqual({ msc: 5_000, mpfMsc: 0, employee: 250, employer: 500, ec: 10 });
  });
  it("rounds to the 500 bracket", () => {
    expect(sssMsc(5_249.99)).toBe(5_000);
    expect(sssMsc(5_250)).toBe(5_500);
    expect(sssMsc(12_345)).toBe(12_500);
    expect(sssMsc(34_749.99)).toBe(34_500);
    expect(sssMsc(34_750)).toBe(35_000);
  });
  it("switches EC to 30 at MSC 15,000 and splits MPF above 20,000", () => {
    expect(sss(14_749).ec).toBe(10);
    expect(sss(14_750).ec).toBe(30);
    expect(sss(26_000)).toEqual({ msc: 26_000, mpfMsc: 6_000, employee: 1_300, employer: 2_600, ec: 30 });
  });
  it("caps at MSC 35,000", () => {
    expect(sss(80_000)).toMatchObject({ msc: 35_000, employee: 1_750, employer: 3_500 });
  });
});

describe("PhilHealth (5%)", () => {
  it("applies the floor and ceiling", () => {
    expect(philhealth(8_000)).toEqual({ employee: 250, employer: 250 });
    expect(philhealth(25_000)).toEqual({ employee: 625, employer: 625 });
    expect(philhealth(150_000)).toEqual({ employee: 2_500, employer: 2_500 });
  });
});

describe("Pag-IBIG", () => {
  it("uses 1% employee share at 1,500 and below", () => {
    expect(pagibig(1_500)).toEqual({ employee: 15, employer: 30 });
  });
  it("caps at a 10,000 fund salary", () => {
    expect(pagibig(20_000)).toEqual({ employee: 200, employer: 200 });
    expect(pagibig(8_000)).toEqual({ employee: 160, employer: 160 });
  });
});

describe("BIR semi-monthly withholding", () => {
  it("follows the TRAIN table", () => {
    expect(withholdingTaxSemiMonthly(10_417)).toBe(0);
    expect(withholdingTaxSemiMonthly(20_000)).toBe(1_604.1);
    expect(withholdingTaxSemiMonthly(50_000)).toBe(8_437.45);
    expect(withholdingTaxSemiMonthly(400_000)).toBe(115_104.15);
  });
});

describe("cutoffShare", () => {
  it("halves always add back to the monthly amount", () => {
    expect(cutoffShare(652.5, 1) + cutoffShare(652.5, 2)).toBe(652.5);
    expect(cutoffShare(0.05, 1) + cutoffShare(0.05, 2)).toBeCloseTo(0.05, 10);
  });
});

describe("computePayslip", () => {
  const employee = { monthlyRate: 26_100, daysPerYear: 261 }; // daily 1,200, hourly 150

  it("computes a semi-monthly payslip with OT, holiday, absence and late", () => {
    const r = computePayslip({
      employee,
      cutoff: 1,
      attendance: [
        { date: "2026-01-02", holiday: "none", isRestDay: false, status: "present", overtimeHours: 2, lateMinutes: 30 },
        { date: "2026-01-05", holiday: "none", isRestDay: false, status: "absent" },
        { date: "2026-01-01", holiday: "regular", isRestDay: false, status: "present" },
      ],
      otherDeductions: [{ label: "Cash advance", amount: 500 }],
    });
    expect(r.rates).toEqual({ monthly: 26_100, daily: 1_200, hourly: 150 });
    expect(r.basicPay).toBe(13_050);
    expect(r.absenceDeduction).toBe(1_200);
    expect(r.lateUndertimeDeduction).toBe(75);
    expect(r.overtimePay).toBe(375);
    expect(r.holidayRestDayPremium).toBe(1_200);
    expect(r.grossPay).toBe(13_350);
    expect(r.sss.employee).toBe(650);
    expect(r.philhealth.employee).toBe(326.25);
    expect(r.pagibig.employee).toBe(100);
    expect(r.taxableIncome).toBe(12_273.75);
    expect(r.withholdingTax).toBe(278.51);
    expect(r.netPay).toBe(13_350 - 1_076.25 - 278.51 - 500);
  });

  it("pays the full rest-day rate, and does not deduct unworked regular holidays", () => {
    const r = computePayslip({
      employee,
      cutoff: 2,
      attendance: [
        { date: "2026-01-18", holiday: "none", isRestDay: true, status: "present", overtimeHours: 1 },
        { date: "2026-01-19", holiday: "regular", isRestDay: false, status: "absent" },
      ],
    });
    expect(r.holidayRestDayPremium).toBe(1_560); // 1.3 x 1,200
    expect(r.overtimePay).toBe(253.5); // 1.69 x 150
    expect(r.absenceDeduction).toBe(0);
  });

  it("skips tax and contributions when flagged", () => {
    const r = computePayslip({
      employee: { ...employee, taxExempt: true, noSss: true, noPhilhealth: true, noPagibig: true },
      cutoff: 1,
      attendance: [],
    });
    expect(r.withholdingTax).toBe(0);
    expect(r.totalDeductions).toBe(0);
    expect(r.netPay).toBe(13_050);
  });
});

import { thirteenthMonth } from "./thirteenth";
describe("13th month pay", () => {
  it("is one twelfth of basic salary earned, exempt up to 90,000", () => {
    const r = thirteenthMonth(26_100 * 12 - 1_275);
    expect(r.thirteenth.amount).toBe(25_993.75);
    expect(r.nonTaxableAllowances).toBe(25_993.75);
    expect(r.netPay).toBe(25_993.75);
    const big = thirteenthMonth(1_200_000, 500);
    expect(big.thirteenth.exempt).toBe(90_000);
    expect(big.thirteenth.taxableExcess).toBe(10_000);
    expect(big.netPay).toBe(99_500);
  });
});
