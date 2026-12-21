import type {
  Adjustment,
  AttendanceRow,
  Deduction,
  Employee,
  EmployeeSnapshot,
  Holiday,
  PayrollRun,
  PayslipDetails,
} from "../types";
import { computePayslip, DEFAULT_LATE_TIERS, type AttendanceDay, type LateTier } from "./compute";
import { round2 } from "./money";
import { datesBetween, weekday } from "./period";
import { hoursFromTimes } from "./time";
import type { StatutoryRates } from "./rates";

export function employeeName(e: Pick<Employee, "last_name" | "first_name" | "middle_name">) {
  return `${e.last_name}, ${e.first_name}${e.middle_name ? ` ${e.middle_name.charAt(0)}.` : ""}`;
}

export function snapshot(e: Employee): EmployeeSnapshot {
  return {
    employee_no: e.employee_no,
    name: employeeName(e),
    position: e.position,
    department: e.department,
    sss_no: e.sss_no,
    philhealth_no: e.philhealth_no,
    pagibig_no: e.pagibig_no,
    tin: e.tin,
    monthly_rate: 0,
    pay_basis: "hourly",
    hourly_rate: round2(dayRate(e) / 8),
    daily_rate: dayRate(e),
  };
}

/** The employee's day rate (older records fall back to their hourly or monthly rate). */
export function dayRate(e: Pick<Employee, "daily_rate" | "hourly_rate" | "monthly_rate" | "days_per_year" | "pay_basis">) {
  if (Number(e.daily_rate) > 0) return Number(e.daily_rate);
  if (e.pay_basis === "hourly" && Number(e.hourly_rate) > 0) return round2(Number(e.hourly_rate) * 8);
  if (Number(e.monthly_rate) > 0) return round2((Number(e.monthly_rate) * 12) / (e.days_per_year || 313));
  return 480;
}

/** True when the person was not employed on that date: before hire, after separation, or in the break before a rehire. */
export function notEmployedOn(e: Pick<Employee, "hire_date" | "separation_date" | "rehire_date" | "previous_separation_date">, d: string) {
  if (e.hire_date && d < e.hire_date) return true;
  if (e.separation_date && d > e.separation_date) return true;
  if (e.previous_separation_date && e.rehire_date && d > e.previous_separation_date && d < e.rehire_date) return true;
  return false;
}

/** Employees who were employed at any point during the period. */
export function isEmployedDuring(e: Employee, start: string, end: string) {
  if (e.hire_date && e.hire_date > end) return false;
  if (e.separation_date && e.separation_date < start) return false;
  return e.status === "active" || (e.separation_date !== null && e.separation_date >= start);
}

/** Amount of a recurring deduction to take this payday. */
export function deductionAmount(d: Deduction): number {
  const per = Number(d.amount_per_payday);
  if (d.balance === null) return per;
  return round2(Math.max(0, Math.min(per, Number(d.balance))));
}

export function buildPayslip(args: {
  employee: Employee;
  run: Pick<PayrollRun, "period_start" | "period_end" | "cutoff">;
  attendance: AttendanceRow[];
  holidays: Holiday[];
  deductions: Deduction[];
  adjustments: Adjustment[];
  rates?: StatutoryRates;
  /** Approved overtime for this period (all employees); only these hours are paid. */
  overtime?: { employee_id: string; hours: number; amount: number }[];
  /** Regional daily minimum wage; employees at or below it are minimum wage earners for tax. */
  minimumWage?: number;
  /**
   * Net salary and taxable pay per employee from this month's 1st cutoff. When given, contributions and tax are
   * taken in full on the 2nd cutoff from the whole month (nothing on the 1st cutoff).
   */
  prior?: Map<string, { netSalary: number; taxable: number }>;
  /** prior holds the previous month's totals: deduct last month's contributions on this 1st cutoff. */
  priorIsPreviousMonth?: boolean;
  /** Late fines by minutes late (Settings); the standard tiers when left out. */
  lateTiers?: LateTier[];
  /** Extra earnings added by the system, e.g. 13th month pay. */
  extra?: { taxable?: { label: string; amount: number }[]; nonTaxable?: { label: string; amount: number }[] };
}): { details: PayslipDetails; snapshot: EmployeeSnapshot } {
  const { employee: e, run } = args;
  const holidayByDate = new Map(args.holidays.map((h) => [h.date, h.type]));

  const attendance: AttendanceDay[] = args.attendance
    .filter((a) => a.employee_id === e.id && a.date >= run.period_start && a.date <= run.period_end)
    .map((a) => {
      const fromTimes =
        a.status === "present" && a.time_in && a.time_out
          ? hoursFromTimes(a.time_in, a.time_out, {
              shiftStart: e.shift_start ?? "07:30",
              shiftEnd: e.shift_end ?? "17:30",
              breakMinutes: a.break_minutes ?? e.break_minutes ?? 120,
            })
          : null;
      return {
        date: a.date,
        holiday: holidayByDate.get(a.date) ?? "none",
        isRestDay: weekday(a.date) === e.rest_day,
        status: a.status,
        hoursWorked: fromTimes?.hoursWorked ?? Number(a.hours_worked),
        lateMinutes: fromTimes?.lateMinutes ?? a.late_minutes,
        undertimeMinutes: fromTimes?.undertimeMinutes ?? a.undertime_minutes,
        overtimeHours: fromTimes?.overtimeHours ?? Number(a.overtime_hours),
        nightDiffHours: fromTimes?.nightDiffHours ?? Number(a.night_diff_hours),
        dayFraction: fromTimes?.dayFraction,
      };
    });

  // Regular holidays with nothing recorded count as not worked (hourly-paid staff are still paid for them).
  const recorded = new Set(attendance.map((a) => a.date));
  for (const h of args.holidays) {
    if (h.date < run.period_start || h.date > run.period_end || recorded.has(h.date)) continue;
    if (h.type === "special") continue;
    attendance.push({ date: h.date, holiday: h.type, isRestDay: weekday(h.date) === e.rest_day, status: "off" });
  }

  // Working days in the period when the person was not yet hired or already separated.
  const notEmployedDays = datesBetween(run.period_start, run.period_end).filter(
    (d) =>
      weekday(d) !== e.rest_day &&
      notEmployedOn(e, d),
  ).length;

  const adj = args.adjustments.filter((a) => a.employee_id === e.id);
  const items = (kind: Adjustment["kind"]) =>
    adj.filter((a) => a.kind === kind).map((a) => ({ label: a.label, amount: Number(a.amount) }));

  const recurring = args.deductions
    .filter((d) => d.employee_id === e.id && d.active && d.start_date <= run.period_end)
    .map((d) => ({ label: d.type, amount: deductionAmount(d), deductionId: d.id }))
    .filter((d) => d.amount > 0);

  const taxableAllowanceItems = [...(args.extra?.taxable ?? []), ...items("taxable_allowance")];
  // Terminated or separated: the whole savings is paid out on the payslip that covers the effective date.
  const savingsRelease = (e.status === "terminated" || e.status === "separated") && e.separation_date
    && e.separation_date >= run.period_start && e.separation_date <= run.period_end && Number(e.savings ?? 0) > 0
    ? [{ label: "Savings (final release)", amount: Number(e.savings), savingsRelease: true }] : [];
  const isFinalSlip = (e.status === "terminated" || e.status === "separated") && !!e.separation_date
    && e.separation_date >= run.period_start && e.separation_date <= run.period_end;
  // Daily allowance: paid per day worked (a half day earns half).
  const daysWorked = attendance
    .filter((a) => a.status === "present" && !notEmployedOn(e, a.date))
    .reduce((t, a) => t + (a.dayFraction ?? 1), 0);
  const allowanceRate = Number(e.daily_allowance ?? 0);
  const dailyAllowance = allowanceRate > 0 && daysWorked > 0
    ? [{ label: `Daily allowance (${daysWorked} day${daysWorked === 1 ? "" : "s"} × ₱${allowanceRate.toLocaleString("en-PH")})`, amount: Math.round(daysWorked * allowanceRate * 100) / 100 }]
    : [];
  const nonTaxableAllowanceItems = [...(args.extra?.nonTaxable ?? []), ...dailyAllowance, ...items("nontaxable_allowance"), ...savingsRelease];
  // Savings per payday: not on the final payslip (the savings are paid out then).
  const perPayday = Number(e.savings_per_payday ?? 0);
  const savingsDeposit = perPayday > 0 && !isFinalSlip && daysWorked > 0
    ? [{ label: "Savings", amount: perPayday, savingsDeposit: true }] : [];
  const deductionItems = [...recurring, ...items("deduction"), ...savingsDeposit];

  const result = computePayslip({
    employee: {
      // Everyone is paid a day rate: 8 paid hours a day, so the hourly rate is the day rate / 8.
      payBasis: "hourly",
      hourlyRate: dayRate(e) / 8,
      monthlyRate: 0,
      daysPerYear: e.days_per_year,
      taxExempt: e.tax_exempt,
      minimumWageEarner: dayRate(e) <= (args.minimumWage ?? 480),
      noSss: e.no_sss,
      noPhilhealth: e.no_philhealth,
      noPagibig: e.no_pagibig,
    },
    cutoff: run.cutoff,
    attendance: attendance.filter(
      (a) => !notEmployedOn(e, a.date),
    ),
    notEmployedDays,
    taxableAllowances: taxableAllowanceItems,
    nonTaxableAllowances: nonTaxableAllowanceItems,
    otherDeductions: deductionItems,
    rates: args.rates,
    lateTiers: args.lateTiers ?? DEFAULT_LATE_TIERS,
    monthlyContributions: args.prior
      ? {
          priorNetSalary: args.prior.get(e.id)?.netSalary ?? 0,
          priorTaxable: args.prior.get(e.id)?.taxable ?? 0,
          // Last payslip of someone leaving: take the month's contributions and tax now.
          final: isFinalSlip,
          previousMonth: args.priorIsPreviousMonth,
        }
      : undefined,
    overtime: args.overtime ? args.overtime.filter((o) => o.employee_id === e.id).map((o) => ({ hours: o.hours, amount: o.amount })) : undefined,
  });

  return {
    snapshot: snapshot(e),
    details: {
      ...result,
      ...(args.prior && args.priorIsPreviousMonth ? { contributionsOn: "15th" as const } : {}),
      ...(args.prior && args.priorIsPreviousMonth && Number(run.cutoff) === 1 ? { contributionsFor: previousMonth(run.period_start) } : {}),
      taxableAllowanceItems, nonTaxableAllowanceItems, deductionItems,
    },
  };
}

/** YYYY-MM of the month before the given date. */
function previousMonth(date: string) {
  const [y, m] = date.split("-").map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
}
