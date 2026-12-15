export const LEAVE_TYPES = {
  SIL: "Service incentive leave",
  VL: "Vacation leave",
  SL: "Sick leave",
  Other: "Other paid leave",
} as const;
export type LeaveType = keyof typeof LEAVE_TYPES;

/** Days of service incentive leave required by law (Labor Code Art. 95) after one year of service. */
export const SIL_DAYS = 5;

/** True if the employee has at least one year of service by the given date. */
export function hasOneYearService(hireDate: string | null, asOf: string) {
  if (!hireDate) return false;
  const [y, m, d] = hireDate.split("-").map(Number);
  const anniversary = `${y + 1}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  return anniversary <= asOf;
}
