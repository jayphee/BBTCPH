/** Departments (separate payroll sections). */
export const DEPARTMENTS = ["GSM", "PUREFOODS", "TAGKAWAYAN"] as const;

/** Every department an employee works in, main department first. */
export function employeeDepartments(e: { department: string | null; departments?: string[] | null }): string[] {
  const all = [...(e.department ? [e.department] : []), ...(e.departments ?? [])];
  return [...new Set(all.filter(Boolean))];
}

/** Department of one attendance day: the one chosen for that day, else the employee's main department. */
export function dayDepartment(day: { department?: string | null }, e: { department: string | null }): string {
  return day.department || e.department || "No department";
}

/** Sort order for department sections. */
export function departmentOrder(a: string, b: string) {
  const ia = (DEPARTMENTS as readonly string[]).indexOf(a), ib = (DEPARTMENTS as readonly string[]).indexOf(b);
  return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.localeCompare(b);
}
