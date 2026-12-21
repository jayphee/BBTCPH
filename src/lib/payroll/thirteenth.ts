import { round2 } from "./money";
import type { PayslipResult } from "./compute";

/** Non-taxable ceiling for 13th month pay and other benefits (TRAIN law). */
export const THIRTEENTH_MONTH_EXEMPT = 90_000;

/**
 * 13th month pay paid inside a regular payroll: one twelfth of the basic salary earned in the year so far
 * (which prorates it automatically), split into its tax-free part and any taxable excess.
 */
export function thirteenthMonthItems(basicEarnedThisYear: number, alreadyPaid = 0) {
  // alreadyPaid: 13th month pay given earlier in the same year (e.g. a final pay after the December payout).
  const amount = round2(Math.max(0, Math.max(0, basicEarnedThisYear) / 12 - alreadyPaid));
  const exempt = Math.min(Math.max(0, THIRTEENTH_MONTH_EXEMPT - alreadyPaid), amount);
  const excess = round2(amount - exempt);
  return {
    amount,
    nonTaxable: exempt > 0 ? [{ label: "13th month pay", amount: exempt }] : [],
    taxable: excess > 0 ? [{ label: "13th month pay (taxable excess)", amount: excess }] : [],
  };
}

/**
 * 13th month pay = total basic salary earned in the calendar year / 12 (PD 851).
 * Basic salary excludes overtime, holiday and night premiums, and allowances,
 * and is net of absences and lates.
 */
export function thirteenthMonth(basicEarnedThisYear: number, deductions = 0): PayslipResult & {
  thirteenth: { basicTotal: number; amount: number; exempt: number; taxableExcess: number };
} {
  const basicTotal = round2(basicEarnedThisYear);
  const amount = round2(basicTotal / 12);
  const exempt = Math.min(THIRTEENTH_MONTH_EXEMPT, amount);
  const taxableExcess = round2(amount - exempt);
  const z = { employee: 0, employer: 0 };
  return {
    rates: { monthly: 0, daily: 0, hourly: 0 },
    payBasis: "monthly", regularHours: 0, paidNotWorked: 0, contributionNet: 0,
    basicPay: 0, notEmployedDays: 0, notEmployedDeduction: 0, absenceDays: 0, absenceDeduction: 0,
    lateUndertimeMinutes: 0, lateUndertimeDeduction: 0, basicEarned: 0, holidayRestDayPremium: 0,
    overtimeHours: 0, overtimePay: 0, nightDiffHours: 0, nightDiffPay: 0,
    taxableAllowances: taxableExcess,
    nonTaxableAllowances: exempt,
    grossPay: amount,
    sss: { ...z, ec: 0, msc: 0 }, philhealth: z, pagibig: z,
    taxableIncome: taxableExcess,
    withholdingTax: 0,
    otherDeductions: round2(deductions),
    totalDeductions: round2(deductions),
    netPay: round2(amount - deductions),
    thirteenth: { basicTotal, amount, exempt, taxableExcess },
  };
}
