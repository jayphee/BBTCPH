"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { currentAdmin, requireSuperAdmin } from "@/lib/supabase/server";
import { MEMO_KINDS } from "@/lib/memos";

function done(path: string, error: { message: string } | null, notice: string): never {
  revalidatePath("/memos");
  revalidatePath("/approvals");
  revalidatePath("/", "layout");
  redirect(`${path}?${error ? `error=${encodeURIComponent(error.message)}` : `notice=${encodeURIComponent(notice)}`}`);
}

/** Issued by the signed-in user, with their saved signature. Super admin memos are approved right away. */
export async function createMemo(formData: FormData) {
  const { supabase, isSuper, email, profile } = await currentAdmin();
  if (!profile.name || !profile.signature) {
    redirect(`/memos?error=${encodeURIComponent("Add your name and signature in Settings first, so they appear on your memos.")}`);
  }
  const text = (k: string) => String(formData.get(k) ?? "").trim();
  const now = new Date().toISOString();
  const row = {
    employee_id: text("employee_id"),
    memo_date: text("memo_date"),
    kind: MEMO_KINDS.includes(text("kind")) ? text("kind") : "General notice",
    subject: text("subject"),
    body: text("body"),
    issued_by_name: profile.name,
    issued_by_position: profile.position,
    issued_by_email: email,
    issuer_signature: profile.signature,
    issuer_signed_at: now,
    status: isSuper ? "approved" : "pending",
    ...(isSuper ? {
      approved_by: email, approved_at: now, approved_by_name: profile.name,
      approved_by_position: profile.position, approver_signature: profile.signature,
    } : {}),
  };
  if (!row.employee_id || !row.subject || !row.body) {
    redirect(`/memos?error=${encodeURIComponent("Choose an employee and fill in the subject and message.")}#new`);
  }
  const { data, error } = await supabase.from("memos").insert(row).select("id").single();
  if (error) redirect(`/memos?error=${encodeURIComponent(error.message)}#new`);
  done(`/memos/${data.id}`, null, isSuper ? "Memo issued and approved. It's ready to print." : "Memo sent to the super admin for approval.");
}

export async function reviewMemo(id: string, approve: boolean, back: string, formData?: FormData) {
  const { supabase, email, profile } = await requireSuperAdmin();
  if (approve && (!profile.name || !profile.signature)) {
    done(back, { message: "Add your name and signature in Settings first; they go on the memo as the approver." }, "");
  }
  const note = formData ? String(formData.get("note") ?? "").trim() || null : null;
  const { error } = await supabase.from("memos").update(approve ? {
    status: "approved", approved_by: email, approved_at: new Date().toISOString(),
    approved_by_name: profile.name, approved_by_position: profile.position, approver_signature: profile.signature, review_note: note,
  } : { status: "rejected", review_note: note }).eq("id", id).eq("status", "pending");
  done(back, error, approve ? "Memo approved. It's ready to print." : "Memo rejected.");
}

/** Called by the Print button on the printed memo. */
export async function markMemoPrinted(id: string) {
  const { supabase, email } = await currentAdmin();
  await supabase.from("memos").update({ status: "printed", printed_at: new Date().toISOString(), printed_by: email })
    .eq("id", id).eq("status", "approved");
  revalidatePath("/memos");
  revalidatePath(`/memos/${id}`);
}

/** The employee signed the paper copy: add the signature from their profile with today's date. */
export async function markSignedByEmployee(id: string) {
  const { supabase, email } = await currentAdmin();
  const { data: m } = await supabase.from("memos").select("employee_id, status").eq("id", id).single();
  if (!m || !["approved", "printed"].includes(m.status)) done(`/memos/${id}`, { message: "The memo must be approved before the employee signs." }, "");
  const { data: media } = await supabase.from("employee_media").select("signature").eq("employee_id", m!.employee_id).maybeSingle();
  if (!media?.signature) {
    done(`/memos/${id}`, { message: "This employee has no signature on their profile yet. Add it under Edit employee details first." }, "");
  }
  const { error } = await supabase.from("memos").update({
    status: "signed", employee_signature: media!.signature, acknowledged_at: new Date().toISOString(), signed_marked_by: email,
  }).eq("id", id);
  done(`/memos/${id}`, error, "Marked as signed by the employee.");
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
  done("/memos", null, "Memo deleted.");
}
