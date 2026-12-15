/**
 * Statutory rates, kept in one place so they are easy to update when the
 * agencies publish new tables. Verified December 2026.
 *
 * - SSS: RA 11199, contribution schedule effective January 2025 (SSS Circular 2024-006).
 * - PhilHealth: RA 11223 (UHC Act), 5% premium from 2024 onward.
 * - Pag-IBIG: HDMF Circular 460, max fund salary 10,000 from February 2024.
 * - BIR: TRAIN (RA 10963) withholding table effective January 1, 2023.
 */
export const RATES = {
  sss: {
    rate: 0.15,
    employeeRate: 0.05,
    employerRate: 0.1,
    minMsc: 5_000,
    maxMsc: 35_000,
    mscStep: 500,
    /** MSC above this amount goes to the Mandatory Provident Fund (MPF / WISP). */
    regularSsMaxMsc: 20_000,
    ecLow: 10,
    ecHigh: 30,
    ecThresholdMsc: 15_000,
  },
  philhealth: {
    rate: 0.05,
    floor: 10_000,
    ceiling: 100_000,
  },
  pagibig: {
    maxFundSalary: 10_000,
    lowIncomeThreshold: 1_500,
    employeeRateLow: 0.01,
    employeeRate: 0.02,
    employerRate: 0.02,
  },
  /** BIR semi-monthly withholding table (TRAIN, 2023 onward). */
  taxSemiMonthly: [
    { over: 0, base: 0, rate: 0 },
    { over: 10_417, base: 0, rate: 0.15 },
    { over: 16_667, base: 937.5, rate: 0.2 },
    { over: 33_333, base: 4_270.7, rate: 0.25 },
    { over: 83_333, base: 16_770.7, rate: 0.3 },
    { over: 333_333, base: 91_770.7, rate: 0.35 },
  ],
} as const;

/**
 * Premium pay multipliers (DOLE Handbook on Workers' Statutory Monetary Benefits).
 * `work` is the rate for the first 8 hours worked on that kind of day,
 * `ot` is the rate per overtime hour, as a multiple of the hourly rate.
 */
export const DAY_MULTIPLIERS = {
  regular: { work: 1.0, ot: 1.25 },
  rest_day: { work: 1.3, ot: 1.69 },
  special: { work: 1.3, ot: 1.69 },
  special_rest_day: { work: 1.5, ot: 1.95 },
  regular_holiday: { work: 2.0, ot: 2.6 },
  regular_holiday_rest_day: { work: 2.6, ot: 3.38 },
  double_holiday: { work: 3.0, ot: 3.9 },
  double_holiday_rest_day: { work: 3.9, ot: 5.07 },
} as const;

export const NIGHT_DIFF_RATE = 0.1;

export type DayKind = keyof typeof DAY_MULTIPLIERS;
