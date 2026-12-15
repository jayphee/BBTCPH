import { RATES } from "./rates";
import { round2 } from "./money";

export interface Contribution {
  employee: number;
  employer: number;
}

export interface SssContribution extends Contribution {
  msc: number;
  /** Employer's Employees' Compensation premium. */
  ec: number;
  /** Portion of the MSC that goes to the Mandatory Provident Fund. */
  mpfMsc: number;
}

/** Monthly Salary Credit for a given monthly compensation. */
export function sssMsc(monthlyCompensation: number): number {
  const { minMsc, maxMsc, mscStep } = RATES.sss;
  const bracket = Math.floor((monthlyCompensation + mscStep / 2) / mscStep) * mscStep;
  return Math.min(maxMsc, Math.max(minMsc, bracket));
}

/** Monthly SSS contribution. */
export function sss(monthlyCompensation: number): SssContribution {
  const s = RATES.sss;
  const msc = sssMsc(monthlyCompensation);
  return {
    msc,
    mpfMsc: Math.max(0, msc - s.regularSsMaxMsc),
    employee: round2(msc * s.employeeRate),
    employer: round2(msc * s.employerRate),
    ec: msc >= s.ecThresholdMsc ? s.ecHigh : s.ecLow,
  };
}

/** Monthly PhilHealth premium, split equally. */
export function philhealth(monthlyBasicSalary: number): Contribution {
  const p = RATES.philhealth;
  const base = Math.min(p.ceiling, Math.max(p.floor, monthlyBasicSalary));
  const total = round2(base * p.rate);
  const employee = round2(total / 2);
  return { employee, employer: round2(total - employee) };
}

/** Monthly Pag-IBIG contribution. */
export function pagibig(monthlyCompensation: number): Contribution {
  const p = RATES.pagibig;
  const base = Math.min(p.maxFundSalary, Math.max(0, monthlyCompensation));
  const eeRate = monthlyCompensation <= p.lowIncomeThreshold ? p.employeeRateLow : p.employeeRate;
  return {
    employee: round2(base * eeRate),
    employer: round2(base * p.employerRate),
  };
}

/** Withholding tax for one semi-monthly payroll period. */
export function withholdingTaxSemiMonthly(taxableIncome: number): number {
  if (taxableIncome <= 0) return 0;
  const table = RATES.taxSemiMonthly;
  let row: (typeof table)[number] = table[0];
  for (const r of table) if (taxableIncome > r.over) row = r;
  return round2(row.base + (taxableIncome - row.over) * row.rate);
}
