"use server";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/supabase/server";
import { hasOneYearService, SIL_DAYS } from "@/lib/leave";
import type { Employee } from "@/lib/types";

export async function setCredit(formData: FormData) {
  const supabase = await requireAdmin();
  await supabase.from("leave_credits").upsert({
    employee_id: String(formData.get("employee_id")),
    year: Number(formData.get("year")),
    leave_type: String(formData.get("leave_type")),
    days: Number(formData.get("days")),
    note: String(formData.get("note") ?? "").trim() || null,
  });
  revalidatePath("/leave");
}

/** Gives 5 days of service incentive leave to every active employee with a year of service by Dec 31. */
export async function grantSil(year: number) {
  const supabase = await requireAdmin();
  const { data } = await supabase.from("employees").select("*").eq("status", "active");
  const rows = ((data ?? []) as Employee[])
    .filter((e) => hasOneYearService(e.hire_date, `${year}-12-31`))
    .map((e) => ({ employee_id: e.id, year, leave_type: "SIL", days: SIL_DAYS }));
  if (rows.length) {
    await supabase.from("leave_credits").upsert(rows, { onConflict: "employee_id,year,leave_type", ignoreDuplicates: true });
  }
  revalidatePath("/leave");
}
