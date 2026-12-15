"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/supabase/server";

export async function addDeduction(formData: FormData) {
  const supabase = await requireAdmin();
  const total = String(formData.get("total_amount") ?? "").trim();
  const { error } = await supabase.from("deductions").insert({
    employee_id: String(formData.get("employee_id")),
    type: String(formData.get("type")),
    description: String(formData.get("description") ?? "").trim() || null,
    amount_per_payday: Number(formData.get("amount_per_payday")),
    total_amount: total ? Number(total) : null,
    balance: total ? Number(total) : null,
    start_date: String(formData.get("start_date")),
  });
  revalidatePath("/deductions");
  if (error) redirect(`/deductions?error=${encodeURIComponent(error.message)}`);
  redirect("/deductions");
}

export async function setDeductionActive(id: string, active: boolean) {
  const supabase = await requireAdmin();
  await supabase.from("deductions").update({ active }).eq("id", id);
  revalidatePath("/deductions");
}
