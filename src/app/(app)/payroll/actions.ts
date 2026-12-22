"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { currentAdmin, requireAdmin, requireSuperAdmin } from "@/lib/supabase/server";
import { buildPayslip, isEmployedDuring, parseLateTiers, payPeriod, ratesFromSettings, round2, snapshot, thirteenthMonth, thirteenthMonthItems } from "@/lib/payroll";
import type { Adjustment, AttendanceRow, Deduction, Employee, Holiday, PayrollRun, Payslip } from "@/lib/types";
import { syncOvertime } from "@/lib/overtime";
import { missingPunches } from "@/lib/missingPunches";

type Supabase = Awaited<ReturnType<typeof requireAdmin>>;

export async function createRun(formData: FormData) {
  const supabase = await requireAdmin();
  const year = Number(formData.get("year"));
  const month = Number(formData.get("month"));
  const cutoff = Number(formData.get("cutoff")) as 1 | 2;
  const p = payPeriod(year, month, cutoff);
  // A forgotten time in or time out must be fixed on the Attendance page before payroll can be generated.
  if ((await missingPunches(supabase, p.start, p.end)).length) {
    redirect(`/payroll?missing=1&year=${year}&month=${month}&cutoff=${cutoff}#missing`);
  }
  // Overtime is only paid once a super admin approves it: warn before generating while some is still pending.
  await syncOvertime(supabase, p.start, p.end);
  const { count: pendingOt } = await supabase.from("overtime_requests").select("id", { count: "exact", head: true })
    .eq("status", "pending").gte("date", p.start).lte("date", p.end);
  if (pendingOt && formData.get("ignore_ot") !== "1") {
    redirect(`/payroll?otwarn=${pendingOt}&year=${year}&month=${month}&cutoff=${cutoff}#overtime`);
  }
  const { data, error } = await supabase
    .from("payroll_runs")
    .insert({ period_start: p.start, period_end: p.end, pay_date: p.payDate, cutoff })
    .select("id")
    .single();
  if (error) redirect(`/payroll?error=${encodeURIComponent(error.code === "23505" ? "A payroll run for that period already exists." : error.message)}`);
  await generate(supabase, data.id);
  redirect(`/payroll/${data.id}`);
}

export async function createThirteenthRun(formData: FormData) {
  const supabase = await requireAdmin();
  const year = Number(formData.get("year"));
  const { data, error } = await supabase
    .from("payroll_runs")
    .insert({
      period_start: `${year}-01-01`,
      period_end: `${year}-12-31`,
      pay_date: String(formData.get("pay_date") || `${year}-12-24`),
      cutoff: 2,
      kind: "thirteenth_month",
    })
    .select("id")
    .single();
  if (error) redirect(`/payroll?error=${encodeURIComponent(error.code === "23505" ? `13th month pay for ${year} already exists.` : error.message)}`);
  await generate(supabase, data.id);
  redirect(`/payroll/${data.id}`);
}

/** 13th month pay from the basic salary earned in every regular payroll of the year. */
async function thirteenthRows(supabase: Supabase, run: PayrollRun) {
  const [emps, runs, adj] = await Promise.all([
    supabase.from("employees").select("*"),
    supabase.from("payroll_runs").select("id").eq("kind", "regular")
      .gte("period_start", run.period_start).lte("period_end", run.period_end),
    supabase.from("adjustments").select("*").eq("payroll_run_id", run.id),
  ]);
  const runIds = (runs.data ?? []).map((r) => r.id);
  const { data: slips } = runIds.length
    ? await supabase.from("payslips").select("employee_id, details").in("payroll_run_id", runIds)
    : { data: [] };
  const earned = new Map<string, number>();
  for (const s of (slips ?? []) as Pick<Payslip, "employee_id" | "details">[]) {
    const d = s.details;
    const basic = d.basicEarned ?? d.basicPay - d.absenceDeduction - d.lateUndertimeDeduction;
    earned.set(s.employee_id, (earned.get(s.employee_id) ?? 0) + basic);
  }
  const adjustments = (adj.data ?? []) as Adjustment[];
  const sumAdj = (e: string, kind: Adjustment["kind"]) =>
    adjustments.filter((a) => a.employee_id === e && a.kind === kind).reduce((t, a) => t + Number(a.amount), 0);

  return ((emps.data ?? []) as Employee[])
    .filter((e) => isEmployedDuring(e, run.period_start, run.period_end))
    .map((e) => {
      const fromPayroll = round2(earned.get(e.id) ?? 0);
      const priorBasic = round2(sumAdj(e.id, "prior_basic"));
      const r = thirteenthMonth(fromPayroll + priorBasic, sumAdj(e.id, "deduction"));
      const details = {
        ...r,
        thirteenth: { ...r.thirteenth, priorBasic },
        taxableAllowanceItems: [],
        nonTaxableAllowanceItems: [],
        deductionItems: adjustments
          .filter((a) => a.employee_id === e.id && a.kind === "deduction")
          .map((a) => ({ label: a.label, amount: Number(a.amount) })),
      };
      return {
        payroll_run_id: run.id,
        employee_id: e.id,
        employee_snapshot: snapshot(e),
        gross_pay: details.grossPay,
        total_deductions: details.totalDeductions,
        net_pay: details.netPay,
        details,
      };
    })
    .filter((row) => row.details.grossPay > 0);
}

/** Basic salary each employee earned in this year's regular payrolls before the given run. */
async function basicEarnedEarlierThisYear(supabase: Supabase, run: PayrollRun) {
  const year = run.period_start.slice(0, 4);
  const { data: runs } = await supabase.from("payroll_runs").select("id, kind")
    .gte("period_start", `${year}-01-01`).lt("period_start", run.period_start);
  const regularIds = new Set((runs ?? []).filter((r) => r.kind === "regular").map((r) => r.id));
  const runIds = (runs ?? []).map((r) => r.id);
  const earned = new Map<string, number>();
  const paid13th = new Map<string, number>();
  if (!runIds.length) return { earned, paid13th };
  const { data: slips } = await supabase.from("payslips").select("employee_id, payroll_run_id, details").in("payroll_run_id", runIds);
  for (const s of (slips ?? []) as Pick<Payslip, "employee_id" | "payroll_run_id" | "details">[]) {
    const d = s.details;
    if (!regularIds.has(s.payroll_run_id)) {
      paid13th.set(s.employee_id, (paid13th.get(s.employee_id) ?? 0) + Number(d.thirteenth?.amount ?? 0));
      continue;
    }
    const basic = d.basicEarned ?? d.basicPay - d.absenceDeduction - d.lateUndertimeDeduction;
    earned.set(s.employee_id, (earned.get(s.employee_id) ?? 0) + basic);
    const got = [...(d.taxableAllowanceItems ?? []), ...(d.nonTaxableAllowanceItems ?? [])]
      .filter((i) => i.label.startsWith("13th month")).reduce((t, i) => t + i.amount, 0);
    if (got) paid13th.set(s.employee_id, (paid13th.get(s.employee_id) ?? 0) + got);
  }
  return { earned, paid13th };
}

/** (Re)computes every payslip in a draft run from the current employee, attendance and deduction data. */
async function generate(supabase: Supabase, runId: string) {
  const { data: runData } = await supabase.from("payroll_runs").select("*").eq("id", runId).single();
  const run = runData as PayrollRun;
  if (run.status !== "draft") throw new Error("Only draft payroll runs can be recomputed.");
  if (run.kind === "thirteenth_month") return replacePayslips(supabase, runId, await thirteenthRows(supabase, run));

  const [emps, att, hol, ded, adj, settings, ot] = await Promise.all([
    supabase.from("employees").select("*"),
    supabase.from("attendance").select("*").gte("date", run.period_start).lte("date", run.period_end),
    supabase.from("holidays").select("*").eq("observed", true).gte("date", run.period_start).lte("date", run.period_end),
    supabase.from("deductions").select("*").eq("active", true),
    supabase.from("adjustments").select("*").eq("payroll_run_id", runId),
    supabase.from("app_settings").select("*").maybeSingle(),
    supabase.from("overtime_requests").select("employee_id, date, hours, rate_per_hour, amount").eq("status", "approved")
      .gte("date", run.period_start).lte("date", run.period_end),
  ]);
  const rates = ratesFromSettings(settings.data);
  const otRate = Number(settings.data?.ot_rate_per_hour ?? 75);
  const overtime = (ot.data ?? []).map((o) => ({
    employee_id: o.employee_id, date: o.date as string, hours: Number(o.hours),
    // The super admin may set the total OT pay for an entry; otherwise hours x the standard rate.
    amount: o.amount != null ? Number(o.amount) : round2(Number(o.hours) * (o.rate_per_hour == null ? otRate : Number(o.rate_per_hour))),
  }));
  const minimumWage = Number(settings.data?.minimum_wage ?? 480);
  const lateTiers = parseLateTiers(settings.data?.late_tiers);
  // SSS, PhilHealth, Pag-IBIG and tax are deducted once a month, from the whole month's net salary
  // (excluding pay for holidays not worked). Settings decides when:
  //  - same_month_30th: on the 2nd cutoff, from this month's 1st cutoff + this cutoff;
  //  - prev_month_15th: on the 1st cutoff, from the previous month's two cutoffs.
  const previousMonthMode = settings.data?.contribution_schedule === "prev_month_15th";
  const prior = new Map<string, { netSalary: number; taxable: number }>();
  const addPrior = async (periodStart: string) => {
    const { data: r } = await supabase.from("payroll_runs").select("id")
      .eq("period_start", periodStart).eq("kind", "regular").eq("branch_id", run.branch_id).maybeSingle();
    if (!r) return;
    const { data: slips } = await supabase.from("payslips").select("employee_id, details").eq("payroll_run_id", r.id);
    for (const fs of slips ?? []) {
      const d = fs.details as Payslip["details"];
      const netSalary = Number(d.contributionNet
        ?? (d.basicEarned ?? d.basicPay - d.notEmployedDeduction - d.absenceDeduction - d.lateUndertimeDeduction) - (d.paidNotWorked ?? 0));
      const p = prior.get(fs.employee_id) ?? { netSalary: 0, taxable: 0 };
      prior.set(fs.employee_id, {
        netSalary: round2(p.netSalary + netSalary),
        taxable: round2(p.taxable + Number(d.taxablePay ?? d.taxableIncome ?? 0)),
      });
    }
  };
  if (Number(run.cutoff) === 2) {
    await addPrior(`${run.period_start.slice(0, 7)}-01`);
  } else if (previousMonthMode) {
    const [y, m] = run.period_start.split("-").map(Number);
    const prev = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
    await addPrior(`${prev}-01`);
    await addPrior(`${prev}-16`);
  }
  const employees = ((emps.data ?? []) as Employee[]).filter((e) => isEmployedDuring(e, run.period_start, run.period_end));
  const adjustments = (adj.data ?? []) as Adjustment[];
  // Net salary from payrolls made before this system (e.g. last month's, for the 15th) counts toward contributions.
  for (const a of adjustments.filter((x) => x.kind === "prior_net_salary")) {
    const p = prior.get(a.employee_id) ?? { netSalary: 0, taxable: 0 };
    prior.set(a.employee_id, { netSalary: round2(p.netSalary + Number(a.amount)), taxable: round2(p.taxable + Number(a.amount)) });
  }

  // 13th month pay is added automatically to the payday chosen in Settings.
  const s13 = settings.data as { thirteenth_month_month?: number; thirteenth_month_cutoff?: number } | null;
  const is13thPayday =
    Number(run.period_start.slice(5, 7)) === Number(s13?.thirteenth_month_month ?? 12) &&
    Number(run.cutoff) === Number(s13?.thirteenth_month_cutoff ?? 1);
  // Terminated or separated employees whose effective date falls in this period get their prorated 13th month
  // with this (final) pay.
  const isFinal = (e: Employee) => (e.status === "terminated" || e.status === "separated") && !!e.separation_date
    && e.separation_date >= run.period_start && e.separation_date <= run.period_end;
  const { earned: earnedBefore, paid13th } = is13thPayday || employees.some(isFinal)
    ? await basicEarnedEarlierThisYear(supabase, run)
    : { earned: new Map<string, number>(), paid13th: new Map<string, number>() };

  const rows = employees.map((employee) => {
    const args = {
      employee,
      run,
      attendance: (att.data ?? []) as AttendanceRow[],
      holidays: (hol.data ?? []) as Holiday[],
      deductions: (ded.data ?? []) as Deduction[],
      adjustments,
      rates,
      overtime,
      minimumWage,
      lateTiers,
      prior,
      priorIsPreviousMonth: previousMonthMode,
    };
    let { details, snapshot } = buildPayslip(args);
    const final = isFinal(employee);
    if ((is13thPayday || final) && employee.thirteenth_month_eligible !== false) {
      const priorBasic = adjustments
        .filter((a) => a.employee_id === employee.id && a.kind === "prior_basic")
        .reduce((t, a) => t + Number(a.amount), 0);
      const basicTotal = round2((earnedBefore.get(employee.id) ?? 0) + priorBasic + details.basicEarned);
      const already = round2(paid13th.get(employee.id) ?? 0);
      const items = thirteenthMonthItems(basicTotal, already);
      if (items.amount > 0) {
        const note = ` (${final ? "prorated, final pay: " : ""}₱${basicTotal.toLocaleString("en-PH", { minimumFractionDigits: 2 })} basic ÷ 12${already ? ` less ₱${already.toLocaleString("en-PH", { minimumFractionDigits: 2 })} already paid` : ""})`;
        ({ details, snapshot } = buildPayslip({
          ...args,
          extra: {
            nonTaxable: items.nonTaxable.map((i) => ({ ...i, label: i.label + note })),
            taxable: items.taxable,
          },
        }));
      }
    }
    return {
      payroll_run_id: runId,
      employee_id: employee.id,
      final_pay: final,
      // DOLE Labor Advisory 06-20: final pay is released within 30 days after separation.
      release_by: final ? addDays(employee.separation_date!, 30) : null,
      employee_snapshot: snapshot,
      gross_pay: details.grossPay,
      total_deductions: details.totalDeductions,
      net_pay: details.netPay,
      details,
    };
  });

  await replacePayslips(supabase, runId, rows);
}

async function replacePayslips(supabase: Supabase, runId: string, rows: object[]) {
  const del = await supabase.from("payslips").delete().eq("payroll_run_id", runId);
  if (del.error) throw new Error(del.error.message);
  if (rows.length) {
    const ins = await supabase.from("payslips").insert(rows);
    if (ins.error) throw new Error(ins.error.message);
  }
}

/** Stops if any day in the run's period is missing a time in or time out (sends the user back to the run page). */
async function blockIfMissingPunches(supabase: Supabase, runId: string) {
  const { data: run } = await supabase.from("payroll_runs").select("period_start, period_end, kind").eq("id", runId).single();
  if (run && run.kind !== "thirteenth_month" && (await missingPunches(supabase, run.period_start, run.period_end)).length) {
    redirect(`/payroll/${runId}?missing=1#missing`);
  }
}

export async function recompute(runId: string) {
  const supabase = await requireAdmin();
  await blockIfMissingPunches(supabase, runId);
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

/** Admin sends a draft payroll to the super admin for approval. */
export async function submitRun(runId: string) {
  const { supabase, email } = await currentAdmin();
  await blockIfMissingPunches(supabase, runId);
  await supabase.from("payroll_runs").update({ status: "submitted", submitted_by: email }).eq("id", runId).eq("status", "draft");
  revalidatePath(`/payroll/${runId}`);
}

/** Super admin sends a submitted payroll back for corrections. */
export async function returnRun(runId: string) {
  const { supabase } = await requireSuperAdmin();
  await supabase.from("payroll_runs").update({ status: "draft" }).eq("id", runId).eq("status", "submitted");
  revalidatePath(`/payroll/${runId}`);
}

/** Super admin approves: locks the payslips, allows printing, and reduces loan balances. */
export async function approveRun(runId: string) {
  const { supabase, email } = await requireSuperAdmin();
  await blockIfMissingPunches(supabase, runId);
  const { data: updated, error } = await supabase
    .from("payroll_runs")
    .update({ status: "finalized", finalized_at: new Date().toISOString(), approved_by: email })
    .eq("id", runId)
    .in("status", ["draft", "submitted"])
    .select("id");
  if (error || !updated?.length) redirect(`/payroll/${runId}?error=${encodeURIComponent(error?.message ?? "Could not approve")}`);

  const { data: slips } = await supabase.from("payslips").select("employee_id, details").eq("payroll_run_id", runId);
  // Savings paid out on a final payslip: the employee's savings balance is now zero.
  for (const s of (slips ?? []) as Pick<Payslip, "employee_id" | "details">[]) {
    if (s.details.nonTaxableAllowanceItems?.some((i) => i.savingsRelease)) {
      await supabase.from("employees").update({ savings: 0, updated_at: new Date().toISOString() }).eq("id", s.employee_id);
    }
  }
  // Savings deducted this payday go into each employee's savings.
  await moveSavings(supabase, (slips ?? []) as Pick<Payslip, "employee_id" | "details">[], 1);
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
  revalidatePath(`/payroll/${runId}`);
}

function addDays(d: string, n: number) {
  const t = new Date(`${d}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
}

/** Records that a held final pay was handed to the employee. */
export async function releaseFinalPay(runId: string, slipId: string, formData: FormData) {
  const { supabase } = await currentAdmin();
  const releasedAt = String(formData.get("released_at") || "") || null;
  if (!releasedAt) return;
  await supabase.from("payslips").update({ released_at: releasedAt }).eq("id", slipId).eq("final_pay", true);
  revalidatePath(`/payroll/${runId}`);
  revalidatePath("/");
}

/** Marks an approved payroll as released (salaries handed out in cash). Final pays stay on hold. */
export async function markPaid(runId: string, formData: FormData) {
  const { supabase } = await currentAdmin();
  const releasedAt = String(formData.get("released_at") || "") || null;
  await supabase.from("payroll_runs").update({ status: "paid", released_at: releasedAt }).eq("id", runId).eq("status", "finalized");
  revalidatePath(`/payroll/${runId}`);
}

export async function deleteDraftRun(runId: string) {
  const supabase = await requireAdmin();
  await supabase.from("payslips").delete().eq("payroll_run_id", runId);
  await supabase.from("adjustments").delete().eq("payroll_run_id", runId);
  await supabase.from("payroll_runs").delete().eq("id", runId).eq("status", "draft");
  redirect("/payroll");
}

/** Adds (sign 1) or takes back (sign -1) the savings deducted on these payslips. */
async function moveSavings(supabase: Supabase, slips: Pick<Payslip, "employee_id" | "details">[], sign: 1 | -1) {
  for (const s of slips) {
    const deposit = (s.details.deductionItems ?? []).filter((i) => i.savingsDeposit).reduce((t, i) => t + i.amount, 0);
    if (deposit <= 0 || !s.employee_id) continue;
    const { data: e } = await supabase.from("employees").select("savings").eq("id", s.employee_id).single();
    await supabase.from("employees")
      .update({ savings: round2(Math.max(0, Number(e?.savings ?? 0) + sign * deposit)), updated_at: new Date().toISOString() })
      .eq("id", s.employee_id);
  }
}

/** Gives back loan amounts taken by payslips of an approved payroll that is being deleted. */
async function restoreLoans(supabase: Supabase, slips: Pick<Payslip, "details" | "employee_id">[]) {
  await moveSavings(supabase, slips, -1);
  // Savings paid out on a deleted final payslip go back to the employee.
  for (const s of slips) {
    const released = (s.details.nonTaxableAllowanceItems ?? []).filter((i) => i.savingsRelease).reduce((t, i) => t + i.amount, 0);
    if (released > 0 && s.employee_id) {
      const { data: e } = await supabase.from("employees").select("savings").eq("id", s.employee_id).single();
      await supabase.from("employees").update({ savings: round2(Number(e?.savings ?? 0) + released), updated_at: new Date().toISOString() }).eq("id", s.employee_id);
    }
  }
  const taken = new Map<string, number>();
  for (const s of slips) for (const d of s.details.deductionItems ?? []) {
    if (d.deductionId) taken.set(d.deductionId, (taken.get(d.deductionId) ?? 0) + d.amount);
  }
  if (!taken.size) return;
  const { data: deds } = await supabase.from("deductions").select("*").in("id", [...taken.keys()]);
  for (const d of (deds ?? []) as Deduction[]) {
    if (d.balance === null) continue;
    await supabase.from("deductions")
      .update({ balance: round2(Number(d.balance) + (taken.get(d.id) ?? 0)), active: true }).eq("id", d.id);
  }
}

/** Super admin: deletes one payslip from a payroll. */
export async function deletePayslip(runId: string, payslipId: string) {
  const { supabase } = await requireSuperAdmin();
  const { data: run } = await supabase.from("payroll_runs").select("*").eq("id", runId).single();
  const { data: slip } = await supabase.from("payslips").select("*").eq("id", payslipId).single();
  if (!slip || !run) redirect(`/payroll/${runId}`);
  const { error } = await supabase.from("payslips").delete().eq("id", payslipId);
  if (error) redirect(`/payroll/${runId}?error=${encodeURIComponent(error.message)}`);
  if (run.status === "finalized" || run.status === "paid") await restoreLoans(supabase, [slip]);
  await supabase.from("deletion_log").insert({
    what: "payslip",
    description: `${slip.employee_snapshot.name}, payroll ${run.period_start} to ${run.period_end}, net ${slip.net_pay}`,
    details: slip,
  });
  revalidatePath(`/payroll/${runId}`);
  redirect(`/payroll/${runId}?notice=${encodeURIComponent(`Payslip of ${slip.employee_snapshot.name} deleted.`)}`);
}

/** Super admin: deletes a whole payroll (any status) with all its payslips. */
export async function deleteRun(runId: string) {
  const { supabase } = await requireSuperAdmin();
  const { data: run } = await supabase.from("payroll_runs").select("*").eq("id", runId).single();
  if (!run) redirect("/payroll");
  const { data: slips } = await supabase.from("payslips").select("employee_id, details").eq("payroll_run_id", runId);
  const { error } = await supabase.from("payroll_runs").delete().eq("id", runId);
  if (error) redirect(`/payroll/${runId}?error=${encodeURIComponent(error.message)}`);
  if (run.status === "finalized" || run.status === "paid") await restoreLoans(supabase, (slips ?? []) as Pick<Payslip, "details" | "employee_id">[]);
  await supabase.from("deletion_log").insert({
    what: "payroll",
    description: `Payroll ${run.period_start} to ${run.period_end} (${run.status}) with ${slips?.length ?? 0} payslip(s)`,
    details: run,
  });
  revalidatePath("/payroll");
  redirect(`/payroll?notice=${encodeURIComponent("Payroll deleted.")}`);
}

/** Super admin: approve or reject one overtime entry, optionally with its own rate per hour. */
export async function reviewOvertime(id: string, approve: boolean, formData: FormData) {
  const { supabase, email } = await requireSuperAdmin();
  const raw = String(formData.get("amount") ?? "").trim();
  const amount = raw === "" ? null : Math.round(Number(raw) * 100) / 100;
  if (amount !== null && !(amount >= 0)) redirect(`/payroll?error=${encodeURIComponent("Enter a valid OT amount.")}#overtime`);
  const { error } = await supabase.from("overtime_requests").update({
    status: approve ? "approved" : "rejected", amount: approve ? amount : null, rate_per_hour: null,
    reviewed_by: email, reviewed_at: new Date().toISOString(),
  }).eq("id", id);
  revalidatePath("/payroll");
  redirect(`/payroll?${error ? `error=${encodeURIComponent(error.message)}` : `notice=${approve ? "Overtime approved." : "Overtime rejected."}`}#overtime`);
}

/** Super admin: approve every pending overtime entry at the standard rate. */
export async function approveAllOvertime() {
  const { supabase, email } = await requireSuperAdmin();
  const { error } = await supabase.from("overtime_requests")
    .update({ status: "approved", reviewed_by: email, reviewed_at: new Date().toISOString() }).eq("status", "pending");
  revalidatePath("/payroll");
  redirect(`/payroll?${error ? `error=${encodeURIComponent(error.message)}` : "notice=All pending overtime approved."}#overtime`);
}

/** Super admin: reject every pending overtime entry (each can be sent back to pending later). */
export async function rejectAllOvertime() {
  const { supabase, email } = await requireSuperAdmin();
  const { error } = await supabase.from("overtime_requests")
    .update({ status: "rejected", amount: null, rate_per_hour: null, reviewed_by: email, reviewed_at: new Date().toISOString() })
    .eq("status", "pending");
  revalidatePath("/payroll");
  redirect(`/payroll?${error ? `error=${encodeURIComponent(error.message)}` : "notice=All pending overtime rejected."}#overtime`);
}

/** Super admin: send a reviewed overtime entry back to pending. */
export async function reopenOvertime(id: string) {
  const { supabase } = await requireSuperAdmin();
  await supabase.from("overtime_requests").update({ status: "pending", rate_per_hour: null, amount: null, reviewed_by: null, reviewed_at: null }).eq("id", id);
  revalidatePath("/payroll");
  redirect("/payroll#overtime");
}
