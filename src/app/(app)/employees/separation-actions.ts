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
  const letterError = await saveLetter(supabase, row!.id, formData.get("letter"));
  if (isSuper) {
    const r = await supabase.rpc("review_separation", { p_id: row!.id, p_approve: true, p_note: null });
    if (r.error) done(back, "error", r.error.message);
  }
  refresh(employeeId);
  if (letterError) done(back, "error", `${isSuper ? "Saved" : "Sent for approval"}, but the letter file was not attached: ${letterError} You can attach it on this page.`);
  done(back, "notice", isSuper ? (kind === "terminated" ? "Employee terminated." : "Resignation recorded.") : "Sent to the super admin for approval.");
}

const MAX_LETTER = 3 * 1024 * 1024;

/** Stores an uploaded letter (photo or PDF) with the separation. Returns an error message, or null. */
async function saveLetter(supabase: Awaited<ReturnType<typeof currentAdmin>>["supabase"], separationId: string, file: FormDataEntryValue | null) {
  if (!(file instanceof File) || file.size === 0) return null;
  if (file.size > MAX_LETTER) return "the file is bigger than 3 MB.";
  if (!["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif", "application/pdf"].includes(file.type)) {
    return "only photos (JPG, PNG) and PDF files can be attached.";
  }
  const data = Buffer.from(await file.arrayBuffer()).toString("base64");
  const { error } = await supabase.from("separation_letters").upsert({
    separation_id: separationId, file_name: file.name.slice(0, 200), mime: file.type, data, uploaded_at: new Date().toISOString(),
  });
  return error ? error.message : null;
}

/** Adds or replaces the letter file of a separation from the employee profile. */
export async function uploadSeparationLetter(separationId: string, employeeId: string, formData: FormData) {
  const { supabase } = await currentAdmin();
  const back = `/employees/${employeeId}`;
  const err = await saveLetter(supabase, separationId, formData.get("letter"));
  refresh(employeeId);
  done(back, err ? "error" : "notice", err ? `Letter not saved: ${err}` : "Letter saved.");
}

export async function reviewSeparation(id: string, approve: boolean, backTo: string, formData?: FormData) {
  const { supabase } = await requireSuperAdmin();
  const note = formData ? String(formData.get("note") ?? "").trim() || null : null;
  const { data, error } = await supabase.rpc("review_separation", { p_id: id, p_approve: approve, p_note: note });
  if (data) refresh(String(data));
  done(backTo, error ? "error" : "notice", error ? error.message : approve ? "Approved." : "Rejected.");
}

/** Super admin: makes a terminated/separated employee active again. */
export async function cancelSeparation(id: string, employeeId: string) {
  const { supabase } = await requireSuperAdmin();
  const { error } = await supabase.rpc("cancel_separation", { p_id: id, p_note: "Resignation withdrawn during the notice period." });
  refresh(employeeId);
  done(`/employees/${employeeId}`, error ? "error" : "notice", error ? error.message : "Resignation cancelled. The employee is active again.");
}

/** Super admin: rehires a terminated / resigned employee after the effective date or last day. */
export async function rehireEmployee(id: string, employeeId: string, form: FormData) {
  const { supabase } = await requireSuperAdmin();
  const rehire = String(form.get("rehire_date") ?? "");
  const { error } = await supabase.rpc("rehire_employee", { p_id: id, p_rehire_date: rehire || null });
  refresh(employeeId);
  done(`/employees/${employeeId}`, error ? "error" : "notice", error ? error.message : "Rehired. The employee is active again from the rehire date.");
}
