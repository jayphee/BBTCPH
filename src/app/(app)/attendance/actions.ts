"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/supabase/server";

const num = (v: FormDataEntryValue | null) => Math.max(0, Number(v ?? 0) || 0);

export async function saveAttendance(date: string, formData: FormData) {
  const supabase = await requireAdmin();
  const ids = formData.getAll("employee_id").map(String);
  const rows = ids.map((id) => {
    const [status, leaveType] = String(formData.get(`${id}.status`)).split(":");
    return {
    employee_id: id,
    date,
    status,
    leave_type: status === "paid_leave" ? (leaveType ?? "Other") : null,
    hours_worked: Math.min(8, num(formData.get(`${id}.hours_worked`))),
    late_minutes: Math.round(num(formData.get(`${id}.late_minutes`))),
    undertime_minutes: Math.round(num(formData.get(`${id}.undertime_minutes`))),
    overtime_hours: num(formData.get(`${id}.overtime_hours`)),
    night_diff_hours: num(formData.get(`${id}.night_diff_hours`)),
    remarks: String(formData.get(`${id}.remarks`) ?? "").trim() || null,
    };
  });
  const { error } = await supabase.from("attendance").upsert(rows);
  revalidatePath("/attendance");
  redirect(`/attendance?date=${date}&${error ? `error=${encodeURIComponent(error.message)}` : "saved=1"}`);
}
