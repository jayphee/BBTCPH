import { DAY_MULTIPLIERS, NIGHT_DIFF_RATE, type DayKind } from "./rates";
import { round2 } from "./money";
import { pagibig, philhealth, sss, withholdingTaxSemiMonthly } from "./contributions";

export type HolidayType = "none" | "special" | "regular" | "double";
/** "off" = did not work on a rest day or holiday (no deduction, no premium). */
export type AttendanceStatus = "present" | "absent" | "off" | "paid_leave" | "unpaid_leave";

export interface AttendanceDay {
  date: string; // YYYY-MM-DD
  holiday: HolidayType;
  isRestDay: boolean;
  status: AttendanceStatus;
  /** Regular hours worked on this day, up to 8. Defaults to 8 when present. */
  hoursWorked?: number;
  lateMinutes?: number;
  undertimeMinutes?: number;
  overtimeHours?: number;
  nightDiffHours?: number;
}

export interface EmployeePayInfo {
  monthlyRate: number;
  /**
   * Equivalent days per year used to get the daily rate from the monthly rate.
   * 313 = 6-day week, 261 = 5-day week, 365 = paid every day including rest days.
   */
  daysPerYear: number;
  /** Minimum wage earners and other exempt employees. */
  taxExempt?: boolean;
  noSss?: boolean;
  noPhilhealth?: boolean;
  noPagibig?: boolean;
}

export interface PayItem {
  label: string;
  amount: number;
}

export interface PayslipInput {
  employee: EmployeePayInfo;
  /** 1 = 1st to 15th (paid on the 15th), 2 = 16th to end of month (paid on the 30th). */
  cutoff: 1 | 2;
  attendance: AttendanceDay[];
  /**
   * Working days in this period before the hire date or after the separation date.
   * Deducted at the daily rate, and contributions are reduced in proportion.
   */
  notEmployedDays?: number;
  taxableAllowances?: PayItem[];
  nonTaxableAllowances?: PayItem[];
  /** Loans, cash advances and other deductions taken this period. */
  otherDeductions?: PayItem[];
}

export interface PayslipResult {
  rates: { monthly: number; daily: number; hourly: number };
  basicPay: number;
  notEmployedDays: number;
  notEmployedDeduction: number;
  absenceDays: number;
  absenceDeduction: number;
  lateUndertimeMinutes: number;
  lateUndertimeDeduction: number;
  /** Basic pay actually earned (after absences, late and proration). Used for 13th month pay. */
  basicEarned: number;
  holidayRestDayPremium: number;
  overtimeHours: number;
  overtimePay: number;
  nightDiffHours: number;
  nightDiffPay: number;
  taxableAllowances: number;
  nonTaxableAllowances: number;
  grossPay: number;
  sss: { employee: number; employer: number; ec: number; msc: number };
  philhealth: { employee: number; employer: number };
  pagibig: { employee: number; employer: number };
  taxableIncome: number;
  withholdingTax: number;
  otherDeductions: number;
  totalDeductions: number;
  netPay: number;
}

export function dayKind(holiday: HolidayType, isRestDay: boolean): DayKind {
  switch (holiday) {
    case "none":
      return isRestDay ? "rest_day" : "regular";
    case "special":
      return isRestDay ? "special_rest_day" : "special";
    case "regular":
      return isRestDay ? "regular_holiday_rest_day" : "regular_holiday";
    case "double":
      return isRestDay ? "double_holiday_rest_day" : "double_holiday";
  }
}

/** Split a monthly amount across the two cutoffs so the halves always add up. */
export function cutoffShare(monthly: number, cutoff: 1 | 2): number {
  const first = round2(monthly / 2);
  return cutoff === 1 ? first : round2(monthly - first);
}

const sum = (items?: PayItem[]) => round2((items ?? []).reduce((t, i) => t + i.amount, 0));

export function computePayslip(input: PayslipInput): PayslipResult {
  const { employee: emp, cutoff, attendance } = input;
  const monthly = emp.monthlyRate;
  const daily = (monthly * 12) / emp.daysPerYear;
  const hourly = daily / 8;
  const perMinute = hourly / 60;
  const restDaysPaid = emp.daysPerYear >= 365;

  let absenceDays = 0;
  let lateUndertimeMinutes = 0;
  let premium = 0;
  let otHours = 0;
  let otPay = 0;
  let ndHours = 0;
  let ndPay = 0;

  for (const day of attendance) {
    const kind = dayKind(day.holiday, day.isRestDay);
    const mult = DAY_MULTIPLIERS[kind];

    if (day.status === "absent" || day.status === "unpaid_leave") {
      // Monthly pay already covers holidays (the 261/313 factors count them as paid days),
      // and rest days are not working days, so only ordinary working days are deducted.
      if (!day.isRestDay && day.holiday === "none") absenceDays += 1;
      continue;
    }
    if (day.status === "paid_leave" || day.status === "off") continue;

    const hours = Math.min(8, day.hoursWorked ?? 8);
    // Monthly pay already covers ordinary working days and holidays at 100%,
    // so only the excess over 100% is added (or the full rate on unpaid rest days).
    const alreadyPaid = day.isRestDay && !restDaysPaid ? 0 : 1;
    premium += (mult.work - alreadyPaid) * hourly * hours;

    lateUndertimeMinutes += (day.lateMinutes ?? 0) + (day.undertimeMinutes ?? 0);

    const ot = day.overtimeHours ?? 0;
    otHours += ot;
    otPay += ot * hourly * mult.ot;

    const nd = day.nightDiffHours ?? 0;
    ndHours += nd;
    ndPay += nd * hourly * mult.work * NIGHT_DIFF_RATE;
  }

  const basicPay = cutoffShare(monthly, cutoff);
  const notEmployedDays = input.notEmployedDays ?? 0;
  const notEmployedDeduction = round2(Math.min(basicPay, notEmployedDays * daily));
  const absenceDeduction = round2(Math.min(basicPay - notEmployedDeduction, absenceDays * daily));
  const lateUndertimeDeduction = round2(lateUndertimeMinutes * perMinute);
  const basicEarned = round2(Math.max(0, basicPay - notEmployedDeduction - absenceDeduction - lateUndertimeDeduction));
  const holidayRestDayPremium = round2(premium);
  const overtimePay = round2(otPay);
  const nightDiffPay = round2(ndPay);
  const taxableAllowances = sum(input.taxableAllowances);
  const nonTaxableAllowances = sum(input.nonTaxableAllowances);

  const grossPay = round2(
    basicPay -
      notEmployedDeduction -
      absenceDeduction -
      lateUndertimeDeduction +
      holidayRestDayPremium +
      overtimePay +
      nightDiffPay +
      taxableAllowances +
      nonTaxableAllowances,
  );

  // Contributions are computed on the monthly rate and split across both paydays.
  // For someone hired or separated mid-period, the rate is reduced to the part of the period they were employed.
  const employedShare = basicPay > 0 ? (basicPay - notEmployedDeduction) / basicPay : 1;
  const base = round2(monthly * employedShare);
  const none = employedShare <= 0;
  const sssM = emp.noSss || none ? { employee: 0, employer: 0, ec: 0, msc: 0 } : sss(base);
  const phM = emp.noPhilhealth || none ? { employee: 0, employer: 0 } : philhealth(base);
  const piM = emp.noPagibig || none ? { employee: 0, employer: 0 } : pagibig(base);

  const sssShare = {
    employee: cutoffShare(sssM.employee, cutoff),
    employer: cutoffShare(sssM.employer, cutoff),
    ec: cutoffShare(sssM.ec, cutoff),
    msc: sssM.msc,
  };
  const phShare = {
    employee: cutoffShare(phM.employee, cutoff),
    employer: cutoffShare(phM.employer, cutoff),
  };
  const piShare = {
    employee: cutoffShare(piM.employee, cutoff),
    employer: cutoffShare(piM.employer, cutoff),
  };

  const employeeContributions = round2(sssShare.employee + phShare.employee + piShare.employee);
  const taxableIncome = Math.max(0, round2(grossPay - nonTaxableAllowances - employeeContributions));
  const withholdingTax = emp.taxExempt ? 0 : withholdingTaxSemiMonthly(taxableIncome);
  const otherDeductions = sum(input.otherDeductions);
  const totalDeductions = round2(employeeContributions + withholdingTax + otherDeductions);

  return {
    rates: { monthly, daily: round2(daily), hourly: round2(hourly) },
    basicPay,
    notEmployedDays,
    notEmployedDeduction,
    absenceDays,
    absenceDeduction,
    lateUndertimeMinutes,
    lateUndertimeDeduction,
    basicEarned,
    holidayRestDayPremium,
    overtimeHours: otHours,
    overtimePay,
    nightDiffHours: ndHours,
    nightDiffPay,
    taxableAllowances,
    nonTaxableAllowances,
    grossPay,
    sss: sssShare,
    philhealth: phShare,
    pagibig: piShare,
    taxableIncome,
    withholdingTax,
    otherDeductions,
    totalDeductions,
    netPay: round2(grossPay - totalDeductions),
  };
}
