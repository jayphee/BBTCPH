import type { Payslip, PayslipDetails } from "../types";
import { departmentOrder } from "../departments";

export type SectionRow = { slip: Payslip; d: PayslipDetails; shared: boolean; days: number };
export type Section = { department: string; rows: SectionRow[] };

/**
 * Groups payslips into department sections. Someone who worked in two departments appears in both, each row
 * showing only that department's share. Payslips made before departments were split count fully in the employee's
 * department.
 */
export function departmentSections(slips: Payslip[]): Section[] {
  const map = new Map<string, SectionRow[]>();
  for (const slip of slips) {
    const shares = slip.details.departments?.length
      ? slip.details.departments
      : [{ department: slip.employee_snapshot.department || "No department", days: (slip.details.regularHours ?? 0) / 8 }];
    for (const sh of shares) {
      const d = { ...slip.details, ...sh } as PayslipDetails;
      const list = map.get(sh.department) ?? [];
      list.push({ slip, d, shared: shares.length > 1, days: Number(sh.days ?? 0) });
      map.set(sh.department, list);
    }
  }
  return [...map.entries()]
    .sort(([a], [b]) => departmentOrder(a, b))
    .map(([department, rows]) => ({
      department,
      rows: rows.sort((a, b) => a.slip.employee_snapshot.name.localeCompare(b.slip.employee_snapshot.name)),
    }));
}
