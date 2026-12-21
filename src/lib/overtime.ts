import "server-only";
import type { createClient } from "@/lib/supabase/server";
import { hoursFromTimes } from "@/lib/payroll";
import type { AttendanceRow, Employee } from "@/lib/types";

type Supabase = Awaited<ReturnType<typeof createClient>>;

export interface OvertimeRequest {
  id: string; employee_id: string; date: string; time_in: string | null; time_out: string | null; hours: number;
  rate_per_hour: number | null; amount: number | null; status: "pending" | "approved" | "rejected"; reviewed_by: string | null;
  reviewed_at: string | null; note: string | null;
}

/**
 * Finds overtime in attendance (time out past the shift end, in 15-minute blocks) and makes sure each one
 * has an overtime request. Pending requests follow attendance edits; reviewed ones are left alone.
 */
export async function syncOvertime(supabase: Supabase, start: string, end: string) {
  const [{ data: att }, { data: emps }, { data: existing }] = await Promise.all([
    supabase.from("attendance").select("employee_id, date, status, time_in, time_out, break_minutes")
      .gte("date", start).lte("date", end).not("time_in", "is", null).not("time_out", "is", null),
    supabase.from("employees").select("id, status, shift_start, shift_end, break_minutes"),
    supabase.from("overtime_requests").select("id, employee_id, date, hours, status").gte("date", start).lte("date", end),
  ]);
  const empById = new Map(((emps ?? []) as Employee[]).map((e) => [e.id, e]));
  const have = new Map((existing ?? []).map((r) => [`${r.employee_id}|${r.date}`, r]));
  const inserts: object[] = [];
  const updates: { id: string; hours: number; time_in: string; time_out: string }[] = [];
  const removals: string[] = [];
  for (const a of (att ?? []) as AttendanceRow[]) {
    const e = empById.get(a.employee_id);
    // Inactive employees are not paid, so no overtime to approve.
    if (!e || e.status === "inactive" || a.status !== "present") continue;
    const { overtimeHours } = hoursFromTimes(a.time_in!, a.time_out!, {
      shiftStart: e.shift_start ?? "07:30", shiftEnd: e.shift_end ?? "17:30", breakMinutes: a.break_minutes ?? e.break_minutes ?? 120,
    });
    const cur = have.get(`${a.employee_id}|${a.date}`);
    have.delete(`${a.employee_id}|${a.date}`);
    if (overtimeHours <= 0) { if (cur?.status === "pending") removals.push(cur.id); continue; }
    if (!cur) inserts.push({ employee_id: a.employee_id, date: a.date, hours: overtimeHours, time_in: a.time_in, time_out: a.time_out });
    else if (cur.status === "pending" && Number(cur.hours) !== overtimeHours) updates.push({ id: cur.id, hours: overtimeHours, time_in: a.time_in!, time_out: a.time_out! });
  }
  for (const r of have.values()) if (r.status === "pending") removals.push(r.id);
  if (inserts.length) await supabase.from("overtime_requests").upsert(inserts, { onConflict: "employee_id,date", ignoreDuplicates: true });
  for (const u of updates) await supabase.from("overtime_requests").update({ hours: u.hours, time_in: u.time_in, time_out: u.time_out }).eq("id", u.id);
  if (removals.length) await supabase.from("overtime_requests").delete().in("id", removals);
}
