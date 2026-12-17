/** Friendly names for employee fields, used in approvals and change logs. */
export const FIELD_LABELS: Record<string, string> = {
  employee_no: "Employee no.", last_name: "Last name", first_name: "First name", middle_name: "Middle name",
  birth_date: "Birth date", gender: "Gender", civil_status: "Civil status", address: "Address", phone: "Phone",
  email: "Email", position: "Position", department: "Department", hire_date: "Hire date",
  separation_date: "Separation date", status: "Status", pay_basis: "Pay basis", hourly_rate: "Hourly rate",
  monthly_rate: "Monthly rate", days_per_year: "Work days per year", shift_start: "Shift start", shift_end: "Shift end",
  break_minutes: "Break (min)", rest_day: "Rest day", thirteenth_month_eligible: "13th month eligible", tax_exempt: "Tax exempt", no_sss: "No SSS",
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
