import { round2 } from "./money";
import type { PayslipResult } from "./compute";

/** Non-taxable ceiling for 13th month pay and other benefits (TRAIN law). */
export const THIRTEENTH_MONTH_EXEMPT = 90_000;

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
    payBasis: "monthly", regularHours: 0, paidNotWorked: 0,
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
