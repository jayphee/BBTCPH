import { DAY_MULTIPLIERS, DEFAULT_RATES, NIGHT_DIFF_RATE, type DayKind, type StatutoryRates } from "./rates";
import { round2 } from "./money";
import { pagibig, philhealth, sss, withholdingTaxMonthly, withholdingTaxSemiMonthly } from "./contributions";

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
  /** 1 = whole day, 0.5 = half day (paid half the day rate), 0 = not counted. Defaults to 1. */
  dayFraction?: number;
}

export interface EmployeePayInfo {
  /**
   * "hourly": paid for the hours actually worked (no work, no pay), plus unworked regular holidays and paid leave.
   * "monthly": fixed semi-monthly pay with deductions for absences, late and undertime.
   */
  payBasis?: "monthly" | "hourly";
  /** Used when payBasis is "hourly". */
  hourlyRate?: number;
  monthlyRate: number;
  /**
   * Equivalent days per year used to get the daily rate from the monthly rate.
   * 313 = 6-day week, 261 = 5-day week, 365 = paid every day including rest days.
   */
  daysPerYear: number;
  /** Exempt from withholding tax altogether. */
  taxExempt?: boolean;
  /**
   * Minimum wage earner (NIRC Sec. 24(A) as amended by RA 9504 / TRAIN): the minimum wage and its holiday pay,
   * overtime, night differential and hazard pay are tax-free; other taxable pay (e.g. taxable allowances) is still taxed.
   */
  minimumWageEarner?: boolean;
  noSss?: boolean;
  noPhilhealth?: boolean;
  noPagibig?: boolean;
}

export interface PayItem {
  label: string;
  amount: number;
  /** Whole savings paid out on the final payslip of a terminated or separated employee. */
  savingsRelease?: boolean;
  /** Savings deducted on this payslip; added to the employee's savings when the payroll is approved. */
  savingsDeposit?: boolean;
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
  /**
   * Approved overtime with its pay rate per hour. When given, it replaces the overtime worked out from time in/out,
   * so only overtime a super admin approved is paid.
   */
  overtime?: { hours: number; amount: number }[];
  /** Loans, cash advances and other deductions taken this period. */
  otherDeductions?: PayItem[];
  /** Contribution rates from Settings; the standard rates when left out. */
  rates?: StatutoryRates;
  /**
   * Day-rate rules (hourly pay basis): each day worked is paid the full day rate, minus a flat fine for being late
   * (by tier) and minus day rate / 8 for every hour short (undertime). Lateness past the last tier is deducted per hour.
   * When left out, hourly-paid staff are simply paid for the hours worked.
   */
  lateTiers?: LateTier[];
  /**
   * When given, SSS, PhilHealth, Pag-IBIG and withholding tax are deducted in full on the 2nd cutoff only.
   * Contributions are based on the month's net salary (gross salary less absences, late and undertime) of both
   * cutoffs: priorNetSalary (1st cutoff) plus this cutoff's. Tax is on the month's taxable pay of both cutoffs
   * (priorTaxable plus this cutoff's) less the month's contributions, using the monthly table.
   * Nothing is deducted on the 1st cutoff. When left out, the monthly amounts are split across both paydays.
   */
  monthlyContributions?: {
    priorNetSalary: number;
    priorTaxable?: number;
    final?: boolean;
    /**
     * Deduct the previous month's contributions on the 1st cutoff (priorNetSalary / priorTaxable are that month's
     * totals) instead of this month's on the 2nd cutoff.
     */
    previousMonth?: boolean;
  };
}

export interface LateTier {
  /** Minutes late, inclusive. */
  from: number;
  to: number;
  amount: number;
}

/** Standard late fines: 1-30 min ₱50, 31-60 min ₱100, 61-70 min ₱200 (late = any time in after the shift start). */
export const DEFAULT_LATE_TIERS: LateTier[] = [
  { from: 1, to: 30, amount: 50 },
  { from: 31, to: 60, amount: 100 },
  { from: 61, to: 70, amount: 200 },
];

/** Reads the late tiers saved in Settings (jsonb), falling back to the standard tiers. */
export function parseLateTiers(v: unknown): LateTier[] {
  if (!Array.isArray(v)) return DEFAULT_LATE_TIERS;
  const tiers = v
    .map((t) => ({ from: Number(t?.from), to: Number(t?.to), amount: Number(t?.amount) }))
    .filter((t) => Number.isFinite(t.from) && Number.isFinite(t.to) && Number.isFinite(t.amount) && t.from > 0 && t.to >= t.from);
  return tiers.length ? tiers : DEFAULT_LATE_TIERS;
}

export interface PayslipResult {
  rates: { monthly: number; daily: number; hourly: number };
  payBasis: "monthly" | "hourly";
  /** Regular hours paid this period (hourly-paid only). */
  regularHours: number;
  /** Pay for unworked regular holidays and paid leave, included in basicPay (hourly-paid only). */
  paidNotWorked: number;
  contributionNet: number;
  basicPay: number;
  notEmployedDays: number;
  notEmployedDeduction: number;
  absenceDays: number;
  absenceDeduction: number;
  lateUndertimeMinutes: number;
  /** Total of late fines and undertime deduction. */
  lateUndertimeDeduction: number;
  /** Day-rate rules only: number of late days fined, total fines, hours short and their deduction. */
  lateCount?: number;
  lateFines?: number;
  undertimeHours?: number;
  undertimeDeduction?: number;
  /** Whole-month contributions: the month's basic pay they were based on (2nd cutoff), 0 on the 1st cutoff. */
  contributionBase?: number;
  /** Month the contributions on this payslip are for (YYYY-MM), when it is not the payslip's own month. */
  contributionsFor?: string;
  /** Which payday carries the month's contributions (shown when this payslip has none). */
  contributionsOn?: "15th" | "30th";
  /** Pay subject to withholding tax before contributions (whole-month mode adds the 1st cutoff's). */
  taxablePay?: number;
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
  const isHourly = emp.payBasis === "hourly";
  const monthly = isHourly ? 0 : emp.monthlyRate;
  const hourly = isHourly ? (emp.hourlyRate ?? 0) : (monthly * 12) / emp.daysPerYear / 8;
  const daily = hourly * 8;
  const perMinute = hourly / 60;
  const restDaysPaid = emp.daysPerYear >= 365;

  let absenceDays = 0;
  let lateUndertimeMinutes = 0;
  let premium = 0;
  let otHours = 0;
  let otPay = 0;
  let ndHours = 0;
  let ndPay = 0;
  let regularHours = 0;
  let hourlyBasic = 0;
  let paidNotWorked = 0;
  let lateCount = 0;
  let lateFines = 0;
  let shortHours = 0;
  const tiers = input.lateTiers ? [...input.lateTiers].sort((a, b) => a.from - b.from) : null;
  const tierMax = tiers?.length ? Math.max(...tiers.map((t) => t.to)) : 0;

  for (const day of attendance) {
    const kind = dayKind(day.holiday, day.isRestDay);
    const mult = DAY_MULTIPLIERS[kind];

    if (isHourly) {
      const regularHoliday = day.holiday === "regular" || day.holiday === "double";
      if (day.status !== "present") {
        // Paid leave, and regular holidays on working days, are paid 8 hours even when not worked.
        if (day.status === "paid_leave" || (regularHoliday && !day.isRestDay)) {
          const paidHours = day.holiday === "double" && day.status !== "paid_leave" ? 16 : 8;
          hourlyBasic += paidHours * hourly;
          paidNotWorked += paidHours * hourly;
        }
        continue;
      }
      let hours = Math.min(8, day.hoursWorked ?? 8);
      const fraction = day.dayFraction ?? 1;
      if (tiers && fraction < 1) {
        // Half day: half the day rate, no undertime. Morning halves can still be late.
        if (fraction <= 0) continue;
        const late = day.lateMinutes ?? 0;
        const tier = late > 0 ? tiers.find((t) => late >= t.from && late <= t.to) : undefined;
        if (tier && tier.amount > 0) { lateCount += 1; lateFines += tier.amount; }
        regularHours += 4;
        hourlyBasic += 4 * hourly;
        premium += (mult.work - 1) * hourly * 4;
        continue;
      }
      if (tiers) {
        // Day rate: the full day is paid; lateness within the tiers is a flat fine instead of lost hours.
        const late = day.lateMinutes ?? 0;
        if (late > 0 && late <= tierMax) {
          hours = Math.min(8, hours + late / 60);
          const tier = tiers.find((t) => late >= t.from && late <= t.to);
          if (tier && tier.amount > 0) { lateCount += 1; lateFines += tier.amount; }
        }
        // Hours are rounded to 2 decimals, so ignore a shortfall under a minute.
        const short = 8 - hours;
        if (short >= 1 / 60) shortHours += short;
        regularHours += 8;
        hourlyBasic += 8 * hourly;
      } else {
        regularHours += hours;
        hourlyBasic += hours * hourly;
      }
      premium += (mult.work - 1) * hourly * hours;
      lateUndertimeMinutes += (day.lateMinutes ?? 0) + (day.undertimeMinutes ?? 0);
      const ot = input.overtime ? 0 : (day.overtimeHours ?? 0);
      otHours += ot;
      otPay += ot * hourly * mult.ot;
      const nd = day.nightDiffHours ?? 0;
      ndHours += nd;
      ndPay += nd * hourly * mult.work * NIGHT_DIFF_RATE;
      continue;
    }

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

    const ot = input.overtime ? 0 : (day.overtimeHours ?? 0);
    otHours += ot;
    otPay += ot * hourly * mult.ot;

    const nd = day.nightDiffHours ?? 0;
    ndHours += nd;
    ndPay += nd * hourly * mult.work * NIGHT_DIFF_RATE;
  }

  for (const o of input.overtime ?? []) {
    otHours += o.hours;
    otPay += o.amount;
  }

  const basicPay = isHourly ? round2(hourlyBasic) : cutoffShare(monthly, cutoff);
  const notEmployedDays = isHourly ? 0 : (input.notEmployedDays ?? 0);
  const notEmployedDeduction = round2(Math.min(basicPay, notEmployedDays * daily));
  const absenceDeduction = round2(Math.min(basicPay - notEmployedDeduction, absenceDays * daily));
  // Hourly-paid employees are simply not paid for the time they were late; nothing more is deducted.
  const undertimeDeduction = round2(shortHours * hourly);
  const lateUndertimeDeduction = isHourly
    ? (tiers ? round2(lateFines + undertimeDeduction) : 0)
    : round2(lateUndertimeMinutes * perMinute);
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
  // Hourly-paid: the monthly basis is this period's basic pay times two (two paydays a month).
  const employedShare = basicPay > 0 ? (basicPay - notEmployedDeduction) / basicPay : 1;
  const mc = input.monthlyContributions;
  // Net salary used for contributions: excludes pay for holidays not worked (it is not "salary earned").
  const contributionNet = round2(Math.max(0, basicEarned - (isHourly ? paidNotWorked : 0)));
  // Previous-month mode: the 1st cutoff carries last month's contributions (from priorNetSalary only).
  const prevNow = !!mc?.previousMonth && cutoff === 1;
  // Whole-month mode deducts on one payday a month; a final payslip always takes what is due,
  // because there is no later payslip that month.
  const skipNow = mc?.previousMonth ? cutoff === 2 && !mc.final : cutoff === 1 && !mc?.final;
  const base = mc
    ? round2(mc.priorNetSalary + (prevNow ? 0 : contributionNet))
    : isHourly ? round2(basicPay * 2) : round2(monthly * employedShare);
  const none = mc ? skipNow || base <= 0 : isHourly ? basicPay <= 0 : employedShare <= 0;
  const rates = input.rates ?? DEFAULT_RATES;
  const sssM = emp.noSss || none ? { employee: 0, employer: 0, ec: 0, msc: 0 } : sss(base, rates);
  const phM = emp.noPhilhealth || none ? { employee: 0, employer: 0 } : philhealth(base, rates);
  const piM = emp.noPagibig || none ? { employee: 0, employer: 0 } : pagibig(base, rates);

  // Whole-month mode: the full monthly amount on the 2nd cutoff. Otherwise half on each payday.
  const share = (n: number) => (mc ? round2(n) : cutoffShare(n, cutoff));
  const sssShare = { employee: share(sssM.employee), employer: share(sssM.employer), ec: share(sssM.ec), msc: sssM.msc };
  const phShare = { employee: share(phM.employee), employer: share(phM.employer) };
  const piShare = { employee: share(piM.employee), employer: share(piM.employer) };

  const employeeContributions = round2(sssShare.employee + phShare.employee + piShare.employee);
  // Taxable pay before contributions. Minimum wage earners: only taxable allowances.
  const taxablePay = emp.minimumWageEarner
    ? Math.max(0, round2(taxableAllowances))
    : Math.max(0, round2(grossPay - nonTaxableAllowances));
  let taxableIncome: number;
  let withholdingTax: number;
  if (mc) {
    // Whole-month mode: tax on the 2nd cutoff only, on both cutoffs' taxable pay, monthly table.
    taxableIncome = skipNow ? 0 : Math.max(0, round2((mc.priorTaxable ?? 0) + (prevNow ? 0 : taxablePay) - (emp.minimumWageEarner ? 0 : employeeContributions)));
    withholdingTax = emp.taxExempt || skipNow ? 0 : withholdingTaxMonthly(taxableIncome);
  } else {
    taxableIncome = Math.max(0, round2(taxablePay - (emp.minimumWageEarner ? 0 : employeeContributions)));
    withholdingTax = emp.taxExempt ? 0 : withholdingTaxSemiMonthly(taxableIncome);
  }
  const otherDeductions = sum(input.otherDeductions);
  const totalDeductions = round2(employeeContributions + withholdingTax + otherDeductions);

  return {
    rates: { monthly, daily: round2(daily), hourly: round2(hourly) },
    payBasis: isHourly ? "hourly" : "monthly",
    regularHours,
    paidNotWorked: round2(paidNotWorked),
    contributionNet,
    basicPay,
    notEmployedDays,
    notEmployedDeduction,
    absenceDays,
    absenceDeduction,
    lateUndertimeMinutes,
    lateUndertimeDeduction,
    ...(mc ? { contributionBase: skipNow ? 0 : base } : {}),
    taxablePay,
    ...(tiers ? { lateCount, lateFines: round2(lateFines), undertimeHours: round2(shortHours), undertimeDeduction } : {}),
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
