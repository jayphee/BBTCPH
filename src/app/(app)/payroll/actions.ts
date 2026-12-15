"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/supabase/server";
import { buildPayslip, isEmployedDuring, payPeriod, round2 } from "@/lib/payroll";
import type { Adjustment, AttendanceRow, Deduction, Employee, Holiday, PayrollRun, Payslip } from "@/lib/types";

type Supabase = Awaited<ReturnType<typeof requireAdmin>>;

export async function createRun(formData: FormData) {
  const supabase = await requireAdmin();
  const year = Number(formData.get("year"));
  const month = Number(formData.get("month"));
  const cutoff = Number(formData.get("cutoff")) as 1 | 2;
  const p = payPeriod(year, month, cutoff);
  const { data, error } = await supabase
    .from("payroll_runs")
    .insert({ period_start: p.start, period_end: p.end, pay_date: p.payDate, cutoff })
    .select("id")
    .single();
  if (error) redirect(`/payroll?error=${encodeURIComponent(error.code === "23505" ? "A payroll run for that period already exists." : error.message)}`);
  await generate(supabase, data.id);
  redirect(`/payroll/${data.id}`);
}

/** (Re)computes every payslip in a draft run from the current employee, attendance and deduction data. */
async function generate(supabase: Supabase, runId: string) {
  const { data: runData } = await supabase.from("payroll_runs").select("*").eq("id", runId).single();
  const run = runData as PayrollRun;
  if (run.status !== "draft") throw new Error("Only draft payroll runs can be recomputed.");

  const [emps, att, hol, ded, adj] = await Promise.all([
    supabase.from("employees").select("*"),
    supabase.from("attendance").select("*").gte("date", run.period_start).lte("date", run.period_end),
    supabase.from("holidays").select("*").gte("date", run.period_start).lte("date", run.period_end),
    supabase.from("deductions").select("*").eq("active", true),
    supabase.from("adjustments").select("*").eq("payroll_run_id", runId),
  ]);
  const employees = ((emps.data ?? []) as Employee[]).filter((e) => isEmployedDuring(e, run.period_start, run.period_end));

  const rows = employees.map((employee) => {
    const { details, snapshot } = buildPayslip({
      employee,
      run,
      attendance: (att.data ?? []) as AttendanceRow[],
      holidays: (hol.data ?? []) as Holiday[],
      deductions: (ded.data ?? []) as Deduction[],
      adjustments: (adj.data ?? []) as Adjustment[],
    });
    return {
      payroll_run_id: runId,
      employee_id: employee.id,
      employee_snapshot: snapshot,
      gross_pay: details.grossPay,
      total_deductions: details.totalDeductions,
      net_pay: details.netPay,
      details,
    };
  });

  const del = await supabase.from("payslips").delete().eq("payroll_run_id", runId);
  if (del.error) throw new Error(del.error.message);
  if (rows.length) {
    const ins = await supabase.from("payslips").insert(rows);
    if (ins.error) throw new Error(ins.error.message);
  }
}

export async function recompute(runId: string) {
  const supabase = await requireAdmin();
  await generate(supabase, runId);
  revalidatePath(`/payroll/${runId}`);
}

export async function addAdjustment(runId: string, formData: FormData) {
  const supabase = await requireAdmin();
  const { error } = await supabase.from("adjustments").insert({
    payroll_run_id: runId,
    employee_id: String(formData.get("employee_id")),
    kind: String(formData.get("kind")),
    label: String(formData.get("label")).trim(),
    amount: Number(formData.get("amount")),
  });
  if (error) redirect(`/payroll/${runId}?error=${encodeURIComponent(error.message)}`);
  await generate(supabase, runId);
  revalidatePath(`/payroll/${runId}`);
}

export async function removeAdjustment(runId: string, id: string) {
  const supabase = await requireAdmin();
  await supabase.from("adjustments").delete().eq("id", id);
  await generate(supabase, runId);
  revalidatePath(`/payroll/${runId}`);
}

/** Locks the run and reduces loan balances by what was deducted. */
export async function finalizeRun(runId: string) {
  const supabase = await requireAdmin();
  const { data: slips } = await supabase.from("payslips").select("details").eq("payroll_run_id", runId);
  const taken = new Map<string, number>();
  for (const s of (slips ?? []) as Pick<Payslip, "details">[]) {
    for (const d of s.details.deductionItems) {
      if (d.deductionId) taken.set(d.deductionId, (taken.get(d.deductionId) ?? 0) + d.amount);
    }
  }
  if (taken.size) {
    const { data: deds } = await supabase.from("deductions").select("*").in("id", [...taken.keys()]);
    for (const d of (deds ?? []) as Deduction[]) {
      if (d.balance === null) continue;
      const balance = round2(Math.max(0, Number(d.balance) - (taken.get(d.id) ?? 0)));
      await supabase.from("deductions").update({ balance, active: balance > 0 }).eq("id", d.id);
    }
  }
  await supabase
    .from("payroll_runs")
    .update({ status: "finalized", finalized_at: new Date().toISOString() })
    .eq("id", runId)
    .eq("status", "draft");
  revalidatePath(`/payroll/${runId}`);
}

export async function markPaid(runId: string) {
  const supabase = await requireAdmin();
  await supabase.from("payroll_runs").update({ status: "paid" }).eq("id", runId).eq("status", "finalized");
  revalidatePath(`/payroll/${runId}`);
}

export async function deleteDraftRun(runId: string) {
  const supabase = await requireAdmin();
  await supabase.from("payslips").delete().eq("payroll_run_id", runId);
  await supabase.from("adjustments").delete().eq("payroll_run_id", runId);
  await supabase.from("payroll_runs").delete().eq("id", runId).eq("status", "draft");
  redirect("/payroll");
}
