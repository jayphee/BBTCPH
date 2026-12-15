export interface Employee {
  id: string;
  employee_no: string;
  last_name: string;
  first_name: string;
  middle_name: string | null;
  birth_date: string | null;
  gender: string | null;
  civil_status: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
  position: string | null;
  department: string | null;
  hire_date: string | null;
  separation_date: string | null;
  status: "active" | "inactive";
  pay_basis: "hourly" | "monthly";
  hourly_rate: number;
  monthly_rate: number;
  days_per_year: number;
  shift_start: string;
  shift_end: string;
  break_minutes: number;
  rest_day: number;
  tax_exempt: boolean;
  no_sss: boolean;
  no_philhealth: boolean;
  no_pagibig: boolean;
  sss_no: string | null;
  philhealth_no: string | null;
  pagibig_no: string | null;
  tin: string | null;
  bank_name: string | null;
  bank_account_no: string | null;
  emergency_contact_name: string | null;
  emergency_contact_phone: string | null;
  notes: string | null;
}

export interface Holiday {
  date: string;
  name: string;
  type: "regular" | "special" | "double";
}

export interface AttendanceRow {
  employee_id: string;
  date: string;
  status: "present" | "absent" | "off" | "paid_leave" | "unpaid_leave";
  hours_worked: number;
  late_minutes: number;
  undertime_minutes: number;
  overtime_hours: number;
  night_diff_hours: number;
  remarks: string | null;
  leave_type: string | null;
  time_in: string | null;
  time_out: string | null;
  break_minutes: number | null;
}

export interface Deduction {
  id: string;
  employee_id: string;
  type: string;
  description: string | null;
  amount_per_payday: number;
  total_amount: number | null;
  balance: number | null;
  start_date: string;
  active: boolean;
}

export interface PayrollRun {
  id: string;
  period_start: string;
  period_end: string;
  pay_date: string;
  cutoff: 1 | 2;
  kind: "regular" | "thirteenth_month";
  status: "draft" | "finalized" | "paid";
  created_at: string;
  finalized_at: string | null;
}

export interface Adjustment {
  id: string;
  payroll_run_id: string;
  employee_id: string;
  kind: "taxable_allowance" | "nontaxable_allowance" | "deduction" | "prior_basic";
  label: string;
  amount: number;
}

export interface Payslip {
  id: string;
  payroll_run_id: string;
  employee_id: string;
  employee_snapshot: EmployeeSnapshot;
  gross_pay: number;
  total_deductions: number;
  net_pay: number;
  details: PayslipDetails;
}

export interface EmployeeSnapshot {
  employee_no: string;
  name: string;
  position: string | null;
  department: string | null;
  sss_no: string | null;
  philhealth_no: string | null;
  pagibig_no: string | null;
  tin: string | null;
  monthly_rate: number;
  pay_basis?: "hourly" | "monthly";
  hourly_rate?: number;
}

import type { PayItem, PayslipResult } from "./payroll";

export interface PayslipDetails extends PayslipResult {
  taxableAllowanceItems: PayItem[];
  nonTaxableAllowanceItems: PayItem[];
  /** Includes recurring deductions; `deductionId` links back to the loan/advance. */
  deductionItems: (PayItem & { deductionId?: string })[];
  /** Only on 13th month payslips. */
  thirteenth?: { basicTotal: number; priorBasic?: number; amount: number; exempt: number; taxableExcess: number };
}

export interface LeaveCredit {
  employee_id: string;
  year: number;
  leave_type: string;
  days: number;
  note: string | null;
}
