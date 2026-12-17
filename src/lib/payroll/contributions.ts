import { RATES, DEFAULT_RATES, type StatutoryRates } from "./rates";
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
export function sssMsc(monthlyCompensation: number, rates: StatutoryRates = DEFAULT_RATES): number {
  const { mscStep } = RATES.sss;
  const minMsc = rates.sssMinMsc;
  const maxMsc = rates.sssMaxMsc;
  const bracket = Math.floor((monthlyCompensation + mscStep / 2) / mscStep) * mscStep;
  return Math.min(maxMsc, Math.max(minMsc, bracket));
}

/** Monthly SSS contribution. */
export function sss(monthlyCompensation: number, rates: StatutoryRates = DEFAULT_RATES): SssContribution {
  const s = RATES.sss;
  const msc = sssMsc(monthlyCompensation, rates);
  return {
    msc,
    mpfMsc: Math.max(0, msc - s.regularSsMaxMsc),
    employee: round2(msc * rates.sssEmployeeRate),
    employer: round2(msc * rates.sssEmployerRate),
    ec: msc >= s.ecThresholdMsc ? s.ecHigh : s.ecLow,
  };
}

/** Monthly PhilHealth premium, split equally. */
export function philhealth(monthlyBasicSalary: number, rates: StatutoryRates = DEFAULT_RATES): Contribution {
  const base = Math.min(rates.philhealthCeiling, Math.max(rates.philhealthFloor, monthlyBasicSalary));
  const total = round2(base * rates.philhealthRate);
  const employee = round2(total / 2);
  return { employee, employer: round2(total - employee) };
}

/** Monthly Pag-IBIG contribution. */
export function pagibig(monthlyCompensation: number, rates: StatutoryRates = DEFAULT_RATES): Contribution {
  const p = RATES.pagibig;
  const base = Math.min(rates.pagibigMaxSalary, Math.max(0, monthlyCompensation));
  const eeRate = monthlyCompensation <= p.lowIncomeThreshold ? p.employeeRateLow : rates.pagibigEmployeeRate;
  return {
    employee: round2(base * eeRate),
    employer: round2(base * rates.pagibigEmployerRate),
  };
}

/** Withholding tax for one semi-monthly payroll period. */
export function withholdingTaxSemiMonthly(taxableIncome: number, table: readonly { over: number; base: number; rate: number }[] = RATES.taxSemiMonthly): number {
  if (taxableIncome <= 0) return 0;
  let row: (typeof table)[number] = table[0];
  for (const r of table) if (taxableIncome > r.over) row = r;
  return round2(row.base + (taxableIncome - row.over) * row.rate);
}

/** Withholding tax on a whole month's taxable pay (BIR monthly table). */
export function withholdingTaxMonthly(taxableIncome: number): number {
  return withholdingTaxSemiMonthly(taxableIncome, RATES.taxMonthly);
}
