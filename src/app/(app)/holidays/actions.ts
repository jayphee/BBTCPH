"use server";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/supabase/server";

export async function addHoliday(formData: FormData) {
  const supabase = await requireAdmin();
  await supabase.from("holidays").upsert({
    date: String(formData.get("date")),
    name: String(formData.get("name")),
    type: String(formData.get("type")),
  });
  revalidatePath("/holidays");
}

export async function deleteHoliday(date: string) {
  const supabase = await requireAdmin();
  await supabase.from("holidays").delete().eq("date", date);
  revalidatePath("/holidays");
}
