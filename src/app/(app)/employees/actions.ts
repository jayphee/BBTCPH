"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { currentAdmin, requireSuperAdmin } from "@/lib/supabase/server";
import { MAX_LEN } from "@/lib/fields";

const TEXT = [
  "employee_no", "last_name", "first_name", "middle_name", "birth_date", "gender", "civil_status",
  "address", "phone", "email", "position", "hire_date", "status",
  "sss_no", "philhealth_no", "pagibig_no", "tin", "bank_name", "bank_account_no",
  "emergency_contact_name", "emergency_contact_phone", "notes",
] as const;
const BOOL = ["thirteenth_month_eligible", "no_sss", "no_philhealth", "no_pagibig"] as const;

const norm = (v: unknown) => (v == null ? "" : String(v).replace(/^(\d{2}:\d{2}):00$/, "$1"));

export async function saveEmployee(id: string | null, formData: FormData) {
  const { supabase, isSuper, branch } = await currentAdmin();
  if (id) {
    const { data: cur } = await supabase.from("employees").select("status").eq("id", id).single();
    if (cur?.status === "terminated" || cur?.status === "separated") {
      redirect(`/employees/${id}?error=${encodeURIComponent(`This employee is ${cur.status}; the profile is read only.`)}`);
    }
  }
  const row: Record<string, unknown> = {};
  for (const k of TEXT) {
    const v = String(formData.get(k) ?? "").trim();
    row[k] = v === "" ? null : MAX_LEN[k] ? v.slice(0, MAX_LEN[k]) : v;
  }
  // Every department the person works in (ticked). The first one is kept in `department` for older screens.
  const depts = [...new Set(formData.getAll("departments").map(String).filter(Boolean))];
  if (!depts.length) redirect(`/employees/${id ?? "new"}?error=${encodeURIComponent("Please tick at least one department.")}`);
  row.departments = depts;
  row.department = depts[0];
  for (const k of BOOL) row[k] = formData.get(k) === "on";
  // Everyone is paid by day rate (hours worked x day rate / 8).
  const { data: wage } = await supabase.from("app_settings").select("minimum_wage").maybeSingle();
  const minimumWage = Number(wage?.minimum_wage ?? 480);
  const daily = Number(formData.get("daily_rate") || minimumWage);
  row.daily_rate = Number.isFinite(daily) && daily > 0 ? Math.round(daily * 100) / 100 : minimumWage;
  // Tax exemption follows the day rate: minimum wage earners (at or below the Settings minimum wage) are handled
  // automatically in payroll, so there is no manual exemption.
  row.tax_exempt = false;
  row.pay_basis = "hourly";
  row.hourly_rate = Math.round((row.daily_rate as number) / 8 * 10000) / 10000;
  const savings = Number(formData.get("savings") || 0);
  row.savings = Number.isFinite(savings) && savings > 0 ? Math.round(savings * 100) / 100 : 0;
  for (const k of ["daily_allowance", "savings_per_payday"] as const) {
    const n = Number(formData.get(k) || 0);
    row[k] = Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 0;
  }
  row.shift_start = String(formData.get("shift_start") || "07:30");
  row.shift_end = String(formData.get("shift_end") || "17:30");
  row.rest_day = Number(formData.get("rest_day"));
  row.status ??= "active";
  const media = { photo: String(formData.get("photo") ?? "") || null, signature: String(formData.get("signature") ?? "") || null };
  const { data: currentMedia } = id
    ? await supabase.from("employee_media").select("photo, signature").eq("employee_id", id).maybeSingle()
    : { data: null };
  const mediaChanges = Object.fromEntries(
    (["photo", "signature"] as const)
      .filter((k) => (currentMedia?.[k] ?? null) !== media[k])
      .map((k) => [k, media[k]]),
  );

  if (!isSuper) {
    // Admins can't change employee records directly: the super admin approves first.
    let data = row;
    if (id) {
      const { data: current } = await supabase.from("employees").select("*").eq("id", id).single();
      data = {
        ...Object.fromEntries(Object.entries(row).filter(([k, v]) => norm(current?.[k]) !== norm(v))),
        ...mediaChanges,
      };
      if (!Object.keys(data).length) redirect(`/employees/${id}?notice=${encodeURIComponent("No changes to submit.")}`);
    }
    const { error } = await supabase
      .from("employee_requests")
      .insert({ employee_id: id, kind: id ? "update" : "create", data: id ? data : { ...data, ...mediaChanges } });
    if (error) redirect(`/employees/${id ?? "new"}?error=${encodeURIComponent(error.message)}`);
    revalidatePath("/approvals");
    redirect(`/employees?notice=${encodeURIComponent("Sent to the super admin for approval.")}`);
  }

  row.updated_at = new Date().toISOString();
  // An employee stays in the branch where they were created; new ones go to the branch being viewed.
  if (!id && branch) row.branch_id = branch.id;
  const { data: saved, error } = id
    ? await supabase.from("employees").update(row).eq("id", id).select("id").single()
    : await supabase.from("employees").insert(row).select("id").single();
  if (error) redirect(`/employees/${id ?? "new"}?error=${encodeURIComponent(error.message)}`);
  if (Object.keys(mediaChanges).length && saved) {
    const m = await supabase.from("employee_media").upsert({ employee_id: saved.id, ...mediaChanges, updated_at: new Date().toISOString() });
    if (m.error) redirect(`/employees/${saved.id}?error=${encodeURIComponent(m.error.message)}`);
  }
  revalidatePath("/employees");
  redirect(id ? `/employees/${id}?notice=Saved.` : "/employees?notice=Employee added.");
}

export async function reviewRequest(requestId: string, approve: boolean, formData?: FormData) {
  const { supabase } = await requireSuperAdmin();
  const note = formData ? String(formData.get("note") ?? "").trim() || null : null;
  const { error } = await supabase.rpc("review_employee_request", { p_id: requestId, p_approve: approve, p_note: note });
  revalidatePath("/approvals");
  revalidatePath("/employees");
  redirect(`/approvals?${error ? `error=${encodeURIComponent(error.message)}` : `notice=${approve ? "Approved." : "Rejected."}`}`);
}

/** Super admin: deletes an employee and everything recorded for them. */
export async function deleteEmployee(id: string) {
  const { supabase } = await requireSuperAdmin();
  const { data: e } = await supabase.from("employees").select("*").eq("id", id).single();
  if (!e) redirect("/employees");
  const { count } = await supabase.from("payslips").select("id", { count: "exact", head: true }).eq("employee_id", id);
  const del1 = await supabase.from("payslips").delete().eq("employee_id", id);
  const del2 = del1.error ? del1 : await supabase.from("employees").delete().eq("id", id);
  if (del2.error) redirect(`/employees/${id}?error=${encodeURIComponent(del2.error.message)}`);
  await supabase.from("deletion_log").insert({
    what: "employee",
    description: `${e.last_name}, ${e.first_name} (${e.employee_no}) with ${count ?? 0} payslip(s)`,
    details: e,
  });
  revalidatePath("/employees");
  redirect(`/employees?notice=${encodeURIComponent(`${e.last_name}, ${e.first_name} was deleted.`)}`);
}
