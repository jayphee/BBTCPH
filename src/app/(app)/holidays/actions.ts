"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { currentAdmin, requireSuperAdmin } from "@/lib/supabase/server";
import { fetchPhHolidays } from "@/lib/holidayImport";
import type { Holiday } from "@/lib/types";

const TYPES = ["regular", "special", "double"];

function done(path: string, error: { message: string } | null, notice: string): never {
  revalidatePath("/holidays");
  revalidatePath("/approvals");
  revalidatePath("/", "layout");
  redirect(`${path}${path.includes("?") ? "&" : "?"}${error ? `error=${encodeURIComponent(error.message)}` : `notice=${encodeURIComponent(notice)}`}`);
}

const yearPath = (formData: FormData) => {
  const y = Number(formData.get("year"));
  return Number.isInteger(y) && y > 2000 ? `/holidays?year=${y}` : "/holidays";
};

/** Adds a holiday, or edits the one on originalDate. Super admins save directly; admins send a request. */
export async function saveHoliday(originalDate: string | null, formData: FormData) {
  const { supabase, isSuper } = await currentAdmin();
  const data = {
    date: String(formData.get("date") ?? ""),
    name: String(formData.get("name") ?? "").trim(),
    type: String(formData.get("type") ?? "regular"),
    observed: formData.get("observed") !== "no",
  };
  if (!data.date || !data.name || !TYPES.includes(data.type)) done(yearPath(formData), { message: "Fill in the date, name and type." }, "");

  if (!isSuper) {
    const { error } = await supabase.from("holiday_requests").insert({
      action: originalDate ? "edit" : "add",
      original_date: originalDate,
      data,
    });
    done(yearPath(formData), error, "Sent to the super admin for approval.");
  }

  if (originalDate && originalDate !== data.date) {
    const del = await supabase.from("holidays").delete().eq("date", originalDate);
    if (del.error) done(yearPath(formData), del.error, "");
  }
  const { error } = await supabase.from("holidays").upsert(data);
  done(yearPath(formData), error, originalDate ? "Holiday updated." : "Holiday added.");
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

/** Bulk action on the ticked holidays: delete, mark observed, or mark not observed. Admins send requests instead. */
export async function bulkHolidays(formData: FormData) {
  const { supabase, isSuper } = await currentAdmin();
  const back = yearPath(formData);
  const op = String(formData.get("op"));
  const dates = formData.getAll("dates").map(String).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d));
  if (!dates.length) done(back, { message: "Tick at least one holiday first." }, "");
  if (!["delete", "observed", "not_observed"].includes(op)) done(back, { message: "Unknown action." }, "");
  const { data } = await supabase.from("holidays").select("*").in("date", dates);
  const list = (data ?? []) as Holiday[];
  const observed = op === "observed";
  const changing = op === "delete" ? list : list.filter((h) => h.observed !== observed);
  if (!changing.length) done(back, null, "Nothing to change.");
  if (!isSuper) {
    const { error } = await supabase.from("holiday_requests").insert(changing.map((h) => op === "delete"
      ? { action: "remove", original_date: h.date, data: h }
      : { action: "edit", original_date: h.date, data: { date: h.date, name: h.name, type: h.type, observed } }));
    done(back, error, `${changing.length} change${changing.length > 1 ? "s" : ""} sent to the super admin for approval.`);
  }
  const { error } = op === "delete"
    ? await supabase.from("holidays").delete().in("date", changing.map((h) => h.date))
    : await supabase.from("holidays").update({ observed }).in("date", changing.map((h) => h.date));
  done(back, error, op === "delete" ? `${changing.length} holiday(s) removed.`
    : `${changing.length} holiday(s) marked ${observed ? "observed" : "not observed"}.`);
}

/** Gets the year's Philippine national holidays online and adds the ones not in the list yet (existing ones are kept). */
export async function importHolidays(formData: FormData) {
  const { supabase, isSuper } = await currentAdmin();
  const back = yearPath(formData);
  const year = Number(formData.get("year"));
  let fetched;
  try {
    fetched = await fetchPhHolidays(year);
  } catch (e) {
    done(back, { message: `Could not get holidays online: ${(e as Error).message}` }, "");
  }
  if (!fetched.length) done(back, { message: `The online source has no ${year} holidays yet. It usually lists this year and next year only.` }, "");
  const { data: existing } = await supabase.from("holidays").select("date").gte("date", `${year}-01-01`).lte("date", `${year}-12-31`);
  const have = new Set((existing ?? []).map((h) => h.date));
  const fresh = fetched.filter((h) => !have.has(h.date)).map((h) => ({
    date: h.date, name: h.note ? `${h.name} (${h.note})` : h.name, type: h.type, observed: h.observed,
  }));
  if (!fresh.length) done(back, null, `All ${fetched.length} holidays for ${year} are already in the list.`);
  if (!isSuper) {
    const { error } = await supabase.from("holiday_requests").insert(fresh.map((h) => ({ action: "add", original_date: null, data: h })));
    done(back, error, `${fresh.length} new holiday(s) for ${year} sent to the super admin for approval.`);
  }
  const { error } = await supabase.from("holidays").insert(fresh);
  done(back, error, `Added ${fresh.length} holiday(s) for ${year} (${fetched.length - fresh.length} were already in the list).`);
}
