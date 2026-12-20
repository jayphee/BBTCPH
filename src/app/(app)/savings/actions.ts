"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { currentAdmin } from "@/lib/supabase/server";
import { round2 } from "@/lib/payroll";

/** Sets an employee's savings amount. Admins send it to the super admin for approval; every change is logged. */
export async function saveSavings(employeeId: string, backTo: string, formData: FormData) {
  const { supabase, isSuper } = await currentAdmin();
  const sep = backTo.includes("?") ? "&" : "?";
  const go = (k: "notice" | "error", m: string) => redirect(`${backTo}${sep}${k}=${encodeURIComponent(m)}`);
  const v = Number(formData.get("savings"));
  if (String(formData.get("savings") ?? "").trim() === "" || !Number.isFinite(v) || v < 0) go("error", "Enter an amount of 0 or more.");
  const amount = round2(v);
  const { data: e } = await supabase.from("employees").select("savings, last_name, first_name").eq("id", employeeId).single();
  if (!e) redirect("/savings");
  if (Number(e.savings) === amount) go("notice", "No change.");
  if (!isSuper) {
    const { error } = await supabase.from("employee_requests").insert({ employee_id: employeeId, kind: "update", data: { savings: amount } });
    if (error) go("error", error.message);
    revalidatePath("/approvals");
    revalidatePath("/savings");
    go("notice", `${e.last_name}, ${e.first_name}: sent to the super admin for approval.`);
  }
  const { error } = await supabase.from("employees").update({ savings: amount, updated_at: new Date().toISOString() }).eq("id", employeeId);
  if (error) go("error", error.message);
  revalidatePath("/savings");
  go("notice", `${e.last_name}, ${e.first_name}: savings saved.`);
}
