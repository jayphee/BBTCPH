"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireSuperAdmin } from "@/lib/supabase/server";
import { DEFAULT_LATE_TIERS, DEFAULT_RATES } from "@/lib/payroll";
import { currentAdmin } from "@/lib/supabase/server";
import { sendSetPasswordEmail } from "@/lib/supabase/email";

const PERCENT = ["sss_employee_rate", "sss_employer_rate", "philhealth_rate", "pagibig_employee_rate", "pagibig_employer_rate"];
const AMOUNT = ["sss_min_msc", "sss_max_msc", "philhealth_floor", "philhealth_ceiling", "pagibig_max_salary"];

export async function saveRates(formData: FormData) {
  const { supabase } = await requireSuperAdmin();
  const row: Record<string, unknown> = {};
  // Percentages are entered as e.g. 5 for 5%.
  for (const k of PERCENT) row[k] = Number(formData.get(k)) / 100;
  for (const k of AMOUNT) row[k] = Number(formData.get(k));
  row.payment_mode = String(formData.get("payment_mode") || "Cash");
  if (formData.has("paper_size")) row.paper_size = formData.get("paper_size") === "long" ? "long" : "short";
  const month = Number(formData.get("thirteenth_month_month"));
  const cutoff = Number(formData.get("thirteenth_month_cutoff"));
  if (month >= 1 && month <= 12) row.thirteenth_month_month = month;
  if (cutoff === 1 || cutoff === 2) row.thirteenth_month_cutoff = cutoff;
  const schedule = String(formData.get("contribution_schedule") ?? "");
  if (schedule === "same_month_30th" || schedule === "prev_month_15th") row.contribution_schedule = schedule;
  const ot = Number(formData.get("ot_rate_per_hour"));
  if (Number.isFinite(ot) && ot >= 0) row.ot_rate_per_hour = ot;
  const minWage = Number(formData.get("minimum_wage"));
  if (Number.isFinite(minWage) && minWage > 0) row.minimum_wage = minWage;
  const unpaid = Number(formData.get("unpaid_hours"));
  if (Number.isFinite(unpaid) && unpaid >= 0 && unpaid <= 4) row.unpaid_break_minutes = Math.round(unpaid * 60);
  if (formData.has("late_from_0")) {
    const tiers = [0, 1, 2, 3]
      .map((i) => ({
        from: Math.round(Number(formData.get(`late_from_${i}`))),
        to: Math.round(Number(formData.get(`late_to_${i}`))),
        amount: Number(formData.get(`late_amount_${i}`)),
      }))
      .filter((t) => t.from > 0 && t.to >= t.from && Number.isFinite(t.amount) && t.amount >= 0)
      .sort((a, b) => a.from - b.from);
    row.late_tiers = tiers;
  }
  const idle = Math.round(Number(formData.get("idle_logout_minutes")));
  if (idle >= 1 && idle <= 480) row.idle_logout_minutes = idle;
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
    ot_rate_per_hour: 75, minimum_wage: 480, unpaid_break_minutes: 120, late_tiers: DEFAULT_LATE_TIERS,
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
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const { error } = await supabase.rpc("create_app_user", {
    p_email: email,
    p_role: formData.get("role") === "super_admin" ? "super_admin" : "admin",
    p_branch: String(formData.get("branch_id") ?? "") || null,
  });
  if (error) back(error, "");
  const sent = await sendSetPasswordEmail(email);
  if (sent.error) back({ message: `User added, but the invite email failed: ${sent.error.message}. Try Manage → Resend invite email later.` }, "");
  back(null, `Invite sent to ${email}. They set their own password from the email.`);
}

export async function confirmUser(userId: string) {
  const { supabase } = await requireSuperAdmin();
  const { error } = await supabase.rpc("confirm_app_user", { p_user: userId });
  back(error, "Email confirmed.");
}

export async function sendPasswordReset(email: string) {
  await requireSuperAdmin();
  const { error } = await sendSetPasswordEmail(email);
  back(error, `Email sent to ${email}.`);
}

export async function setUserBranch(userId: string, formData: FormData) {
  const { supabase } = await requireSuperAdmin();
  const { error } = await supabase.from("admins").update({ branch_id: String(formData.get("branch_id") ?? "") || null }).eq("user_id", userId);
  back(error, "Branch updated.");
}

/** Any user: their own name, position and signature (used on memos they issue or approve). */
export async function saveMyProfile(formData: FormData) {
  const { supabase } = await currentAdmin();
  const { error } = await supabase.rpc("update_my_profile", {
    p_name: String(formData.get("full_name") ?? ""),
    p_position: String(formData.get("position") ?? ""),
    p_signature: String(formData.get("signature") ?? ""),
  });
  revalidatePath("/", "layout");
  const back = String(formData.get("back") ?? "/settings");
  redirect(`${back.startsWith("/") ? back : "/settings"}${back.includes("?") ? "&" : "?"}${error ? `error=${encodeURIComponent(error.message)}` : "notice=Your name and signature are saved."}#me`);
}
