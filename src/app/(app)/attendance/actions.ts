"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/supabase/server";

const time = (v: FormDataEntryValue | null) => {
  const s = String(v ?? "").trim();
  return /^\d{1,2}:\d{2}$/.test(s) ? s : null;
};

export async function saveAttendance(date: string, formData: FormData) {
  const supabase = await requireAdmin();
  const ids = formData.getAll("employee_id").map(String);
  const rows = ids.map((id) => {
    const [status, leaveType] = String(formData.get(`${id}.status`)).split(":");
    // Absent or on leave: the choice wins and any punch times are cleared.
    const away = status === "absent" || status === "paid_leave" || status === "unpaid_leave";
    const timeIn = away ? null : time(formData.get(`${id}.time_in`));
    const timeOut = away ? null : time(formData.get(`${id}.time_out`));
    const brk = String(formData.get(`${id}.break_minutes`) ?? "").trim();
    return {
      employee_id: id,
      date,
      // Entering both times on a rest day or holiday ("Off") marks the person present (they worked).
      status: timeIn && timeOut && status === "off" ? "present" : status,
      leave_type: status === "paid_leave" ? (leaveType ?? "Other") : null,
      time_in: timeIn,
      time_out: timeOut,
      break_minutes: brk === "" ? null : Math.max(0, Math.min(240, Number(brk) || 0)),
      remarks: String(formData.get(`${id}.remarks`) ?? "").trim() || null,
      // Department chosen for the day (only shown for employees in more than one department); saving confirms it.
      department: String(formData.get(`${id}.department`) ?? "").trim() || null,
      // Someone in more than one department (the form shows a department box) needs one chosen for a day worked.
      department_reviewed: !(formData.has(`${id}.department`) && status === "present" && !String(formData.get(`${id}.department`) ?? "").trim()),
    };
  });
  // A "present" row with no times entered means nothing was recorded for that person: don't save it
  // (otherwise someone who didn't come in would be counted as present and paid).
  const toSave = rows.filter((r) => !(r.status === "present" && !r.time_in && !r.time_out));
  const { error } = toSave.length ? await supabase.from("attendance").upsert(toSave) : { error: null };
  revalidatePath("/attendance");
  redirect(`/attendance?date=${date}&${error ? `error=${encodeURIComponent(error.message)}` : "saved=1"}`);
}
