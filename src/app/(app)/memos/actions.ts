"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { currentAdmin, requireSuperAdmin } from "@/lib/supabase/server";
import { MEMO_KINDS } from "@/lib/memos";


export async function createMemo(formData: FormData) {
  const { supabase } = await currentAdmin();
  const text = (k: string) => String(formData.get(k) ?? "").trim();
  const row = {
    employee_id: text("employee_id"),
    memo_date: text("memo_date"),
    kind: MEMO_KINDS.includes(text("kind")) ? text("kind") : "General notice",
    subject: text("subject"),
    body: text("body"),
    issued_by_name: text("issued_by_name"),
    issued_by_position: text("issued_by_position") || null,
    issuer_signature: text("issuer_signature") || null,
  };
  if (!row.employee_id || !row.subject || !row.body || !row.issued_by_name) {
    redirect(`/memos?error=${encodeURIComponent("Choose an employee and fill in the subject, message and issued by.")}#new`);
  }
  const { data, error } = await supabase.from("memos").insert(row).select("id").single();
  if (error) redirect(`/memos?error=${encodeURIComponent(error.message)}#new`);
  revalidatePath("/memos");
  redirect(`/memos/${data.id}?notice=${encodeURIComponent("Memo issued. Print it, or have the employee sign below.")}`);
}

/** The employee signs to acknowledge receipt. */
export async function acknowledgeMemo(id: string, formData: FormData) {
  const { supabase } = await currentAdmin();
  const signature = String(formData.get("employee_signature") ?? "");
  if (!signature) redirect(`/memos/${id}?error=${encodeURIComponent("Have the employee sign in the box first.")}`);
  const { error } = await supabase.from("memos")
    .update({ employee_signature: signature, acknowledged_at: new Date().toISOString() }).eq("id", id);
  revalidatePath(`/memos/${id}`);
  redirect(`/memos/${id}?${error ? `error=${encodeURIComponent(error.message)}` : "notice=Signed by the employee."}`);
}

export async function deleteMemo(id: string) {
  const { supabase } = await requireSuperAdmin();
  const { data: m } = await supabase.from("memos").select("memo_no, subject, memo_date, employees(last_name, first_name)").eq("id", id).maybeSingle();
  const { error } = await supabase.from("memos").delete().eq("id", id);
  if (error) redirect(`/memos/${id}?error=${encodeURIComponent(error.message)}`);
  if (m) {
    const e = m.employees as unknown as { last_name: string; first_name: string } | null;
    await supabase.from("deletion_log").insert({
      what: "memo",
      description: `Memo ${m.memo_date} "${m.subject}" to ${e ? `${e.last_name}, ${e.first_name}` : "employee"}`,
    });
  }
  revalidatePath("/memos");
  redirect("/memos?notice=Memo deleted.");
}
