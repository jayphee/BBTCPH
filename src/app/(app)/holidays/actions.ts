"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { currentAdmin, requireSuperAdmin } from "@/lib/supabase/server";

const TYPES = ["regular", "special", "double"];

function done(path: string, error: { message: string } | null, notice: string): never {
  revalidatePath("/holidays");
  revalidatePath("/approvals");
  revalidatePath("/", "layout");
  redirect(`${path}?${error ? `error=${encodeURIComponent(error.message)}` : `notice=${encodeURIComponent(notice)}`}`);
}

/** Adds a holiday, or edits the one on originalDate. Super admins save directly; admins send a request. */
export async function saveHoliday(originalDate: string | null, formData: FormData) {
  const { supabase, isSuper } = await currentAdmin();
  const data = {
    date: String(formData.get("date") ?? ""),
    name: String(formData.get("name") ?? "").trim(),
    type: String(formData.get("type") ?? "regular"),
  };
  if (!data.date || !data.name || !TYPES.includes(data.type)) done("/holidays", { message: "Fill in the date, name and type." }, "");

  if (!isSuper) {
    const { error } = await supabase.from("holiday_requests").insert({
      action: originalDate ? "edit" : "add",
      original_date: originalDate,
      data,
    });
    done("/holidays", error, "Sent to the super admin for approval.");
  }

  if (originalDate && originalDate !== data.date) {
    const del = await supabase.from("holidays").delete().eq("date", originalDate);
    if (del.error) done("/holidays", del.error, "");
  }
  const { error } = await supabase.from("holidays").upsert(data);
  done("/holidays", error, originalDate ? "Holiday updated." : "Holiday added.");
}

export async function deleteHoliday(date: string) {
  const { supabase, isSuper } = await currentAdmin();
  if (!isSuper) {
    const { data: h } = await supabase.from("holidays").select("*").eq("date", date).maybeSingle();
    const { error } = await supabase.from("holiday_requests").insert({ action: "remove", original_date: date, data: h ?? {} });
    done("/holidays", error, "Removal sent to the super admin for approval.");
  }
  const { error } = await supabase.from("holidays").delete().eq("date", date);
  done("/holidays", error, "Holiday removed.");
}

export async function reviewHoliday(id: string, approve: boolean, back: string, formData?: FormData) {
  const { supabase } = await requireSuperAdmin();
  const note = formData ? String(formData.get("note") ?? "").trim() || null : null;
  const { error } = await supabase.rpc("review_holiday_request", { p_id: id, p_approve: approve, p_note: note });
  done(back, error, approve ? "Approved." : "Rejected.");
}
