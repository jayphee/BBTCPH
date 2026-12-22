/** Friendly names for employee fields, used in approvals and change logs. */
export const FIELD_LABELS: Record<string, string> = {
  employee_no: "Employee no.", last_name: "Last name", first_name: "First name", middle_name: "Middle name",
  birth_date: "Birth date", gender: "Gender", civil_status: "Civil status", address: "Address", phone: "Phone",
  email: "Email", position: "Position", department: "Department", departments: "Departments", hire_date: "Hire date",
  separation_date: "Separation / Termination date", rehire_date: "Rehire date", previous_separation_date: "Previous separation date", status: "Status", daily_rate: "Day rate", savings: "Savings", savings_per_payday: "Savings per payday", daily_allowance: "Daily allowance",
  shift_start: "Shift start", shift_end: "Shift end",
  rest_day: "Rest day", thirteenth_month_eligible: "13th month eligible", no_sss: "No SSS",
  no_philhealth: "No PhilHealth", no_pagibig: "No Pag-IBIG", sss_no: "SSS no.", philhealth_no: "PhilHealth no.",
  pagibig_no: "Pag-IBIG no.", tin: "TIN", bank_name: "Bank", bank_account_no: "Bank account",
  emergency_contact_name: "Emergency contact", emergency_contact_phone: "Emergency phone", notes: "Notes", photo: "2x2 photo", signature: "Signature",
};

export function showValue(v: unknown): string {
  if (v === null || v === undefined || v === "") return "—";
  if (v === true) return "Yes";
  if (v === false) return "No";
  if (typeof v === "string" && v.startsWith("data:image")) return "(new image)";
  return String(v).replace(/^(\d{2}:\d{2}):00$/, "$1");
}

/** Longest text allowed per employee field, so the 201 file always fits on one A4 page. */
export const MAX_LEN: Record<string, number> = {
  employee_no: 20, last_name: 40, first_name: 40, middle_name: 30, phone: 20, email: 60, address: 120,
  position: 40, sss_no: 20, philhealth_no: 20, pagibig_no: 20, tin: 20, bank_name: 40, bank_account_no: 30,
  emergency_contact_name: 50, emergency_contact_phone: 20, notes: 300,
};
