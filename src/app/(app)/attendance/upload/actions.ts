"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { currentAdmin } from "@/lib/supabase/server";
import { readXls } from "@/lib/attendance/xls";
import { normalizeId, parseDeviceExport } from "@/lib/attendance/fingerprint";
import { datesBetween, weekday } from "@/lib/payroll/period";
import { notEmployedOn } from "@/lib/payroll/build";
import { employeeDepartments } from "@/lib/departments";

const back = (q: string): never => redirect(`/attendance/upload?${q}`);

/**
 * Imports the fingerprint device's "Employee Attendance Record" (.xls).
 * Every User ID must match an employee no. in this branch. Days that already have attendance are never overwritten.
 */
export async function uploadFingerprint(formData: FormData) {
  const { supabase, branch } = await currentAdmin();
  const file = formData.get("file");
  if (!(file instanceof File) || !file.size) back(`error=${encodeURIComponent("Choose the attendance file first.")}`);
  const f = file as File;
  if (f.size > 3_000_000) back(`error=${encodeURIComponent("That file is too large. Upload the daily .xls from the attendance device.")}`);

  let parsed;
  try {
    const sheets = readXls(await f.arrayBuffer());
    parsed = parseDeviceExport(sheets[0]?.grid ?? []);
  } catch (e) {
    back(`error=${encodeURIComponent(e instanceof Error ? e.message : "Couldn't read that file.")}`);
  }
  const x = parsed!;

  const { data: emps } = await supabase.from("employees")
    .select("id, employee_no, last_name, first_name, status, rest_day, hire_date, separation_date, rehire_date, previous_separation_date, department, departments");
  const byNo = new Map((emps ?? []).map((e) => [normalizeId(e.employee_no), e]));
  const unknown = x.employees.filter((d) => !byNo.has(normalizeId(d.userId)));
  if (unknown.length) {
    const list = unknown.map((u) => `${u.userId} (${u.name || "no name"})`).join(", ");
    back(`error=${encodeURIComponent(
      `Nothing was uploaded. These User IDs from the device have no matching employee no. in ${branch?.name ?? "this"} branch: ${list}. ` +
      "Create these employees first (use the same number as the device), then upload the file again.",
    )}`);
  }

  // Employees in more than one department: the department is left blank and an admin has to choose it
  // for each day in Attendance (payroll waits until then).
  const multi = (e: { department: string | null; departments: string[] | null }) => employeeDepartments(e).length > 1;
  const rows = x.records.map((r) => {
    const e = byNo.get(normalizeId(r.userId))!;
    return {
      employee_id: e.id,
      date: r.date,
      status: "present",
      time_in: r.timeIn as string | null,
      time_out: r.timeOut as string | null,
      remarks: r.note ? `Attendance upload: ${r.note}` : "Attendance upload",
      department: null,
      department_reviewed: !multi(e),
    };
  });
  // Working days with no punch at all are marked absent. A working day = the store was open (someone punched in that
  // day), not the employee's rest day, not an observed holiday, and the employee was employed. Inactive employees skipped.
  const openDays = new Set(x.records.map((r) => r.date));
  const { data: hols } = x.periodStart
    ? await supabase.from("holidays").select("date").eq("observed", true).gte("date", x.periodStart).lte("date", x.periodEnd)
    : { data: [] };
  const holidays = new Set((hols ?? []).map((h) => h.date));
  const punched = new Set(rows.map((r) => `${r.employee_id}|${r.date}`));
  const workDays = x.periodStart ? datesBetween(x.periodStart, x.periodEnd).filter((d) => openDays.has(d) && !holidays.has(d)) : [];
  const absentRows = x.employees.flatMap((d) => {
    const e = byNo.get(normalizeId(d.userId))!;
    if (e.status !== "active" && e.status !== "terminated" && e.status !== "separated") return [];
    return workDays
      .filter((day) => weekday(day) !== e.rest_day && !notEmployedOn(e, day) && !punched.has(`${e.id}|${day}`))
      .map((day) => ({
        employee_id: e.id, date: day, status: "absent", time_in: null, time_out: null,
        remarks: "Attendance upload: no time in or out", department: null, department_reviewed: true,
      }));
  });
  rows.push(...absentRows);

  // Never overwrite: days already recorded (by hand or an earlier upload) are kept as they are.
  const { data: inserted, error } = rows.length
    ? await supabase.from("attendance").upsert(rows, { onConflict: "employee_id,date", ignoreDuplicates: true }).select("employee_id, date")
    : { data: [], error: null };
  if (error) back(`error=${encodeURIComponent(error.message)}`);
  const added = new Set((inserted ?? []).map((r) => `${r.employee_id}|${r.date}`));
  const nameOf = (id: string) => { const e = (emps ?? []).find((x) => x.id === id); return e ? `${e.last_name}, ${e.first_name}` : id; };
  const notes = [
    ...rows.filter((r) => !added.has(`${r.employee_id}|${r.date}`))
      .map((r) => ({ kind: "kept", date: r.date, name: nameOf(r.employee_id), text: "Already recorded, kept the existing entry" })),
    ...rows.filter((r) => r.status === "absent" && added.has(`${r.employee_id}|${r.date}`))
      .map((r) => ({ kind: "absent", date: r.date, name: nameOf(r.employee_id), text: "No time in or out: marked absent" })),
    ...rows.filter((r) => r.status !== "absent" && added.has(`${r.employee_id}|${r.date}`) && r.remarks !== "Attendance upload")
      .map((r) => ({ kind: "check", date: r.date, name: nameOf(r.employee_id), text: r.remarks.replace(/^Attendance upload: /, "") })),
  ];

  const { data: log, error: logErr } = await supabase.from("attendance_uploads").insert({
    file_name: f.name.slice(0, 200),
    period_start: x.periodStart,
    period_end: x.periodEnd,
    employees: x.employees.length,
    added: added.size,
    skipped: rows.length - added.size,
    notes,
  }).select("id").single();
  if (logErr) back(`error=${encodeURIComponent(logErr.message)}`);
  revalidatePath("/attendance");
  revalidatePath("/");
  back(`upload=${log!.id}`);
}
