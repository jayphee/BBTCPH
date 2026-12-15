"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireSuperAdmin } from "@/lib/supabase/server";
import { DEFAULT_RATES } from "@/lib/payroll";

const PERCENT = ["sss_employee_rate", "sss_employer_rate", "philhealth_rate", "pagibig_employee_rate", "pagibig_employer_rate"];
const AMOUNT = ["sss_min_msc", "sss_max_msc", "philhealth_floor", "philhealth_ceiling", "pagibig_max_salary"];

export async function saveRates(formData: FormData) {
  const { supabase } = await requireSuperAdmin();
  const row: Record<string, number | string | boolean> = {};
  // Percentages are entered as e.g. 5 for 5%.
  for (const k of PERCENT) row[k] = Number(formData.get(k)) / 100;
  for (const k of AMOUNT) row[k] = Number(formData.get(k));
  row.payment_mode = String(formData.get("payment_mode") || "Cash");
  const month = Number(formData.get("thirteenth_month_month"));
  const cutoff = Number(formData.get("thirteenth_month_cutoff"));
  if (month >= 1 && month <= 12) row.thirteenth_month_month = month;
  if (cutoff === 1 || cutoff === 2) row.thirteenth_month_cutoff = cutoff;
  const { error } = await supabase.from("app_settings").update(row).eq("id", true);
  revalidatePath("/settings");
  redirect(`/settings?${error ? `error=${encodeURIComponent(error.message)}` : "notice=Settings saved. New and recomputed payrolls use them."}`);
}

export async function resetRates() {
  const { supabase } = await requireSuperAdmin();
  const d = DEFAULT_RATES;
  await supabase.from("app_settings").update({
    sss_employee_rate: d.sssEmployeeRate, sss_employer_rate: d.sssEmployerRate,
    sss_min_msc: d.sssMinMsc, sss_max_msc: d.sssMaxMsc,
    philhealth_rate: d.philhealthRate, philhealth_floor: d.philhealthFloor, philhealth_ceiling: d.philhealthCeiling,
    pagibig_employee_rate: d.pagibigEmployeeRate, pagibig_employer_rate: d.pagibigEmployerRate,
    pagibig_max_salary: d.pagibigMaxSalary,
  }).eq("id", true);
  revalidatePath("/settings");
  redirect("/settings?notice=Rates reset to the standard values.");
}

export async function setRole(userId: string, role: "admin" | "super_admin" | "remove") {
  const { supabase } = await requireSuperAdmin();
  const { error } = role === "remove"
    ? await supabase.from("admins").delete().eq("user_id", userId)
    : await supabase.from("admins").update({ role }).eq("user_id", userId);
  revalidatePath("/settings");
  redirect(`/settings?${error ? `error=${encodeURIComponent(error.message)}` : "notice=User updated."}`);
}

function back(error: { message: string } | null, notice: string): never {
  revalidatePath("/settings");
  redirect(`/settings?${error ? `error=${encodeURIComponent(error.message)}` : `notice=${encodeURIComponent(notice)}`}`);
}

export async function saveBranches(formData: FormData) {
  const { supabase, branches } = await requireSuperAdmin();
  for (const b of branches) {
    const name = String(formData.get(`name_${b.id}`) ?? "").trim() || b.name;
    const { error } = await supabase.from("branches").update({
      name,
      address: String(formData.get(`address_${b.id}`) ?? "").trim(),
      tin: String(formData.get(`tin_${b.id}`) ?? "").trim(),
    }).eq("id", b.id);
    if (error) back(error, "");
  }
  revalidatePath("/", "layout");
  back(null, "Branches saved.");
}

export async function createUser(formData: FormData) {
  const { supabase } = await requireSuperAdmin();
  const { error } = await supabase.rpc("create_app_user", {
    p_email: String(formData.get("email") ?? ""),
    p_password: String(formData.get("password") ?? ""),
    p_role: formData.get("role") === "super_admin" ? "super_admin" : "admin",
    p_branch: String(formData.get("branch_id") ?? "") || null,
    p_confirm: formData.get("confirm") === "on",
  });
  back(error, formData.get("confirm") === "on"
    ? "User created. They can sign in now."
    : "User created. Confirm their email here before they can sign in.");
}

export async function confirmUser(userId: string) {
  const { supabase } = await requireSuperAdmin();
  const { error } = await supabase.rpc("confirm_app_user", { p_user: userId });
  back(error, "Email confirmed. They can sign in now.");
}

export async function resetPassword(userId: string, formData: FormData) {
  const { supabase } = await requireSuperAdmin();
  const { error } = await supabase.rpc("set_app_user_password", { p_user: userId, p_password: String(formData.get("password") ?? "") });
  back(error, "Password changed.");
}

export async function setUserBranch(userId: string, formData: FormData) {
  const { supabase } = await requireSuperAdmin();
  const { error } = await supabase.from("admins").update({ branch_id: String(formData.get("branch_id") ?? "") || null }).eq("user_id", userId);
  back(error, "Branch updated.");
}
