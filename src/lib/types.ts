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
  /** Main department. */
  department: string | null;
  /** Every department the employee works in (main first). */
  departments: string[];
  hire_date: string | null;
  separation_date: string | null;
  rehire_date?: string | null;
  previous_separation_date?: string | null;
  status: "active" | "inactive" | "terminated" | "separated";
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
  thirteenth_month_eligible: boolean;
  branch_id: string;
  daily_rate: number;
  /** Savings amount kept for the employee (a stored value, not deducted from pay). */
  savings: number;
  /** Amount deducted from every payslip and added to savings when the payroll is approved. */
  savings_per_payday: number;
  /** Non-taxable allowance paid per day worked. */
  daily_allowance: number;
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
  /** false: not observed, so payroll treats it as an ordinary working day. */
  observed: boolean;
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
  /** Department worked that day (empty = main department). */
  department: string | null;
  /** False while an admin still has to confirm the department of an uploaded day. */
  department_reviewed: boolean;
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
  branch_id: string;
  status: "draft" | "submitted" | "finalized" | "paid";
  created_at: string;
  finalized_at: string | null;
  submitted_by: string | null;
  approved_by: string | null;
  released_at: string | null;
}

export interface Adjustment {
  id: string;
  payroll_run_id: string;
  employee_id: string;
  kind: "taxable_allowance" | "nontaxable_allowance" | "deduction" | "prior_basic" | "prior_net_salary";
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
  /** Final pay (covers the last day): held when the payroll is released, released separately. */
  final_pay?: boolean;
  release_by?: string | null;
  released_at?: string | null;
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
  daily_rate?: number;
}

import type { PayItem, PayslipResult } from "./payroll";

/**
 * One department's share of a payslip: pay for the days worked there; per-person amounts (allowances other than
 * the daily allowance, contributions, tax, loans) split by each department's share of earnings. Same field names as
 * the payslip, so reports can show a share like a payslip.
 */
export interface DepartmentShare {
  department: string;
  days: number;
  regularHours: number;
  absenceDays: number;
  notEmployedDays: number;
  lateCount: number;
  undertimeHours: number;
  totalDeductions: number;
  basicPay: number;
  paidNotWorked: number;
  notEmployedDeduction: number;
  absenceDeduction: number;
  lateUndertimeDeduction: number;
  lateFines?: number;
  undertimeDeduction?: number;
  holidayRestDayPremium: number;
  overtimePay: number;
  nightDiffPay: number;
  taxableAllowances: number;
  nonTaxableAllowances: number;
  grossPay: number;
  sss: { employee: number; employer: number; ec: number; msc: number };
  philhealth: { employee: number; employer: number };
  pagibig: { employee: number; employer: number };
  withholdingTax: number;
  otherDeductions: number;
  netPay: number;
  /** This department's part of each payslip line (same weights as the totals above). */
  taxableAllowanceItems: PayItem[];
  nonTaxableAllowanceItems: PayItem[];
  deductionItems: (PayItem & { deductionId?: string })[];
}

export interface PayslipDetails extends PayslipResult {
  /** Split by department (one entry for someone who worked in one department only). */
  departments?: DepartmentShare[];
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

export interface EmployeeRequest {
  id: string;
  employee_id: string | null;
  kind: "create" | "update";
  data: Partial<Employee>;
  status: "pending" | "approved" | "rejected";
  requested_by: string;
  requested_at: string;
  reviewed_by: string | null;
  reviewed_at: string | null;
  review_note: string | null;
}

export interface EmployeeLog {
  id: number;
  employee_id: string;
  action: "created" | "updated";
  changes: Record<string, [unknown, unknown]>;
  changed_by: string | null;
  approved_by: string | null;
  changed_at: string;
}

export interface HolidayRequest {
  id: string;
  action: "add" | "edit" | "remove";
  original_date: string | null;
  data: Partial<Holiday>;
  status: "pending" | "approved" | "rejected";
  requested_by: string;
  requested_at: string;
  reviewed_by: string | null;
  review_note: string | null;
}

export interface Memo {
  id: string;
  memo_no: number;
  employee_id: string;
  memo_date: string;
  kind: string;
  subject: string;
  body: string;
  issued_by_name: string;
  issued_by_position: string | null;
  issuer_signature: string | null;
  employee_signature: string | null;
  acknowledged_at: string | null;
  created_by: string;
  created_at: string;
  status: "pending" | "rejected" | "approved" | "printed" | "signed";
  issued_by_email: string | null;
  issuer_signed_at: string | null;
  approved_by_name: string | null;
  approved_by_position: string | null;
  approver_signature: string | null;
  approved_by: string | null;
  approved_at: string | null;
  review_note: string | null;
  printed_at: string | null;
  printed_by: string | null;
  signed_marked_by: string | null;
}


export interface Separation {
  id: string;
  employee_id: string;
  kind: "terminated" | "resigned";
  reason: string;
  notice_date: string;
  /** Termination: effective date. Resignation: last day. Paid up to and including this day. */
  effective_date: string;
  status: "pending" | "approved" | "rejected" | "cancelled" | "rehired";
  requested_by: string | null;
  requested_by_name: string | null;
  requested_at: string;
  reviewed_by: string | null;
  approver_name: string | null;
  approver_position: string | null;
  approver_signature: string | null;
  reviewed_at: string | null;
  review_note: string | null;
  savings_at_approval: number | null;
}
