"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/supabase/server";

const TEXT = [
  "employee_no", "last_name", "first_name", "middle_name", "birth_date", "gender", "civil_status",
  "address", "phone", "email", "position", "department", "hire_date", "separation_date", "status",
  "sss_no", "philhealth_no", "pagibig_no", "tin", "bank_name", "bank_account_no",
  "emergency_contact_name", "emergency_contact_phone", "notes",
] as const;
const BOOL = ["tax_exempt", "no_sss", "no_philhealth", "no_pagibig"] as const;

export async function saveEmployee(id: string | null, formData: FormData) {
  const supabase = await requireAdmin();
  const row: Record<string, unknown> = {};
  for (const k of TEXT) {
    const v = String(formData.get(k) ?? "").trim();
    row[k] = v === "" ? null : v;
  }
  for (const k of BOOL) row[k] = formData.get(k) === "on";
  row.pay_basis = formData.get("pay_basis") === "monthly" ? "monthly" : "hourly";
  row.hourly_rate = Number(formData.get("hourly_rate") || 0);
  row.monthly_rate = Number(formData.get("monthly_rate") || 0);
  row.shift_start = String(formData.get("shift_start") || "08:00");
  row.shift_end = String(formData.get("shift_end") || "17:00");
  const brk = String(formData.get("break_minutes") ?? "").trim();
  row.break_minutes = brk === "" ? 60 : Number(brk);
  row.days_per_year = Number(formData.get("days_per_year"));
  row.rest_day = Number(formData.get("rest_day"));
  row.status ??= "active";
  row.updated_at = new Date().toISOString();

  const { error } = id
    ? await supabase.from("employees").update(row).eq("id", id)
    : await supabase.from("employees").insert(row);
  if (error) redirect(`/employees/${id ?? "new"}?error=${encodeURIComponent(error.message)}`);
  revalidatePath("/employees");
  redirect("/employees");
}
