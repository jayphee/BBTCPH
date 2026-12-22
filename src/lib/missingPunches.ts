import type { createClient } from "@/lib/supabase/server";

type Supabase = Awaited<ReturnType<typeof createClient>>;
export type MissingPunch = { date: string; employee_id: string; name: string; missing: "time in" | "time out" | "department" };

type Emp = { last_name: string; first_name: string; status?: string };
const empOf = (a: { employees: unknown }) => (Array.isArray(a.employees) ? a.employees[0] : a.employees) as Emp | null;

/** What a missing item is called on screen. */
export function missingLabel(m: Pick<MissingPunch, "missing">) {
  return m.missing === "department" ? "Choose department" : `No ${m.missing}`;
}

/**
 * Days that hold up payroll: present days with a time in but no time out (or the reverse), e.g. a forgotten punch,
 * and uploaded days of employees in more than one department whose department hasn't been confirmed yet.
 */
export async function missingPunches(supabase: Supabase, start: string, end: string): Promise<MissingPunch[]> {
  const [{ data }, { data: dept }] = await Promise.all([
    supabase.from("attendance")
      .select("date, employee_id, time_in, time_out, employees(last_name, first_name, status)")
      .eq("status", "present").gte("date", start).lte("date", end)
      .or("time_in.is.null,time_out.is.null")
      .order("date"),
    supabase.from("attendance")
      .select("date, employee_id, employees(last_name, first_name, status)")
      .eq("status", "present").eq("department_reviewed", false).gte("date", start).lte("date", end)
      .order("date"),
  ]);
  // Inactive employees are not paid, so their days don't hold up payroll.
  const active = (a: { employees: unknown }) => empOf(a)?.status !== "inactive";
  const name = (a: { employees: unknown }) => { const e = empOf(a); return e ? `${e.last_name}, ${e.first_name}` : "—"; };
  const punches = (data ?? [])
    .filter((a) => (a.time_in == null) !== (a.time_out == null))
    .filter(active)
    .map((a): MissingPunch => ({ date: a.date, employee_id: a.employee_id, name: name(a), missing: a.time_in == null ? "time in" : "time out" }));
  const depts = (dept ?? []).filter(active)
    .map((a): MissingPunch => ({ date: a.date, employee_id: a.employee_id, name: name(a), missing: "department" }));
  return [...punches, ...depts].sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name));
}
