import type { createClient } from "@/lib/supabase/server";

type Supabase = Awaited<ReturnType<typeof createClient>>;
export type MissingPunch = { date: string; employee_id: string; name: string; missing: "time in" | "time out" };

/** Present days in the period with a time in but no time out (or the reverse), e.g. a forgotten punch. */
export async function missingPunches(supabase: Supabase, start: string, end: string): Promise<MissingPunch[]> {
  const { data } = await supabase.from("attendance")
    .select("date, employee_id, time_in, time_out, employees(last_name, first_name, status)")
    .eq("status", "present").gte("date", start).lte("date", end)
    .or("time_in.is.null,time_out.is.null")
    .order("date");
  return (data ?? [])
    .filter((a) => (a.time_in == null) !== (a.time_out == null))
    // Inactive employees are not paid, so their punches don't hold up payroll.
    .filter((a) => {
      const e = (Array.isArray(a.employees) ? a.employees[0] : a.employees) as { status?: string } | null;
      return e?.status !== "inactive";
    })
    .map((a) => {
      const e = (Array.isArray(a.employees) ? a.employees[0] : a.employees) as { last_name: string; first_name: string } | null;
      return { date: a.date, employee_id: a.employee_id, name: e ? `${e.last_name}, ${e.first_name}` : "—", missing: a.time_in == null ? "time in" : "time out" };
    });
}
