"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { currentAdmin, requireSuperAdmin } from "@/lib/supabase/server";

const done = (path: string, k: "notice" | "error", m: string) =>
  redirect(`${path}${path.includes("?") ? "&" : "?"}${k}=${encodeURIComponent(m)}`);

function refresh(employeeId: string) {
  revalidatePath(`/employees/${employeeId}`);
  revalidatePath("/employees");
  revalidatePath("/approvals");
}

/** Terminate (kind "terminated") or resign (kind "resigned"). The super admin's own request is approved at once. */
export async function requestSeparation(employeeId: string, kind: "terminated" | "resigned", formData: FormData) {
  const { supabase, isSuper, profile } = await currentAdmin();
  const back = `/employees/${employeeId}`;
  const reason = String(formData.get("reason") ?? "").trim().slice(0, 1000);
  const effective = String(formData.get("effective_date") ?? "");
  const notice = String(formData.get("notice_date") ?? "") || undefined;
  if (!reason) done(back, "error", "Please give a reason.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(effective)) done(back, "error", kind === "resigned" ? "Please set the last day." : "Please set the effective date.");
  const { data: e } = await supabase.from("employees").select("status, hire_date").eq("id", employeeId).single();
  if (!e || (e.status !== "active" && e.status !== "inactive")) done(back, "error", "This employee is already terminated or separated.");
  if (e!.hire_date && effective < e!.hire_date) done(back, "error", "The date can't be before the hire date.");
  const { data: row, error } = await supabase.from("separations")
    .insert({ employee_id: employeeId, kind, reason, effective_date: effective, notice_date: notice, requested_by_name: profile?.name ?? null })
    .select("id").single();
  if (error) done(back, "error", error.message.includes("separations_one_open") ? "There is already a request for this employee." : error.message);
  if (isSuper) {
    const r = await supabase.rpc("review_separation", { p_id: row!.id, p_approve: true, p_note: null });
    if (r.error) done(back, "error", r.error.message);
  }
  refresh(employeeId);
  done(back, "notice", isSuper ? (kind === "terminated" ? "Employee terminated." : "Resignation recorded.") : "Sent to the super admin for approval.");
}

export async function reviewSeparation(id: string, approve: boolean, backTo: string, formData?: FormData) {
  const { supabase } = await requireSuperAdmin();
  const note = formData ? String(formData.get("note") ?? "").trim() || null : null;
  const { data, error } = await supabase.rpc("review_separation", { p_id: id, p_approve: approve, p_note: note });
  if (data) refresh(String(data));
  done(backTo, error ? "error" : "notice", error ? error.message : approve ? "Approved." : "Rejected.");
}

/** Super admin: makes a terminated/separated employee active again. */
export async function cancelSeparation(id: string, employeeId: string, form: FormData) {
  const { supabase } = await requireSuperAdmin();
  const rehire = String(form.get("rehire_date") ?? "");
  const { error } = await supabase.rpc("cancel_separation", {
    p_id: id, p_note: "Cancelled; employee reinstated.", p_rehire_date: rehire || null,
  });
  refresh(employeeId);
  done(`/employees/${employeeId}`, error ? "error" : "notice", error ? error.message : "Cancelled. The employee is active again from the rehire date.");
}
