import { currentAdmin } from "@/lib/supabase/server";
import { DEFAULT_RATES, parseLateTiers, ratesFromSettings } from "@/lib/payroll";
import { PAPER, paperOf } from "@/lib/paper";
import { confirmUser, createUser, sendPasswordReset, resetRates, saveBranches, saveMyProfile, saveRates, setRole, setUserBranch } from "./actions";
import LockNote from "@/components/LockNote";
import SignaturePad from "@/components/SignaturePad";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

function Num({ name, label, value, std, percent, disabled }: {
  name: string; label: string; value: number; std: number; percent?: boolean; disabled: boolean;
}) {
  const shown = percent ? +(value * 100).toFixed(2) : value;
  const standard = percent ? `${+(std * 100).toFixed(2)}%` : `₱${std.toLocaleString("en-PH")}`;
  return (
    <div>
      <label className="label" htmlFor={name}>{label}</label>
      <div className="flex items-center gap-1">
        <input className="input" id={name} name={name} type="number" step="any" min="0" defaultValue={shown} disabled={disabled} required />
        <span className="text-sm text-slate-500">{percent ? "%" : "₱"}</span>
      </div>
      <p className={`mt-0.5 text-xs ${shown === (percent ? +(std * 100).toFixed(2) : std) ? "text-slate-400" : "font-medium text-amber-700"}`}>
        Standard: {standard}
      </p>
      {disabled && <LockNote />}
    </div>
  );
}

export default async function SettingsPage({ searchParams }: PageProps<"/settings">) {
  const { notice, error } = await searchParams;
  const { supabase, isSuper, email, branch, branches, profile } = await currentAdmin();
  const [{ data: settings }, { data: userData }] = await Promise.all([
    supabase.from("app_settings").select("*").maybeSingle(),
    supabase.rpc("list_app_users"),
  ]);
  const users = (userData ?? []) as {
    user_id: string; email: string; role: string; branch_id: string | null; confirmed: boolean; last_sign_in_at: string | null;
  }[];
  const { data: deletions } = await supabase.from("deletion_log").select("*").order("deleted_at", { ascending: false }).limit(20);
  const r = ratesFromSettings(settings);
  const lateTiers = parseLateTiers(settings?.late_tiers);
  const d = DEFAULT_RATES;
  const ro = !isSuper;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="h1">Settings</h1>
        {ro && <p className="text-sm text-slate-600">You can view these settings. Only a super admin can change them.</p>}
      </div>
      {notice && <p className="notice">{String(notice)}</p>}
      {error && <p className="error">{String(error)}</p>}

      <form id="me" action={saveMyProfile} className="card grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <h2 className="h2">My name and signature</h2>
          <p className="text-sm text-slate-600">
            Used on memos you issue{isSuper ? " or approve" : ""}. Your signature is added automatically with the date signed.
          </p>
        </div>
        <div className="space-y-3">
          <div>
            <label className="label" htmlFor="full_name">Full name *</label>
            <input className="input" id="full_name" name="full_name" defaultValue={profile.name ?? ""} required placeholder="e.g. Maria Santos" />
          </div>
          <div>
            <label className="label" htmlFor="my_position">Position</label>
            <input className="input" id="my_position" name="position" defaultValue={profile.position ?? ""} placeholder="e.g. Branch Manager" />
          </div>
          {profile.signatureDate && (
            <p className="text-xs text-slate-500">Signature saved {new Date(profile.signatureDate).toLocaleString("en-PH", { timeZone: "Asia/Manila" })}</p>
          )}
        </div>
        <SignaturePad name="signature" initial={profile.signature} label="My signature *" height={150} />
        <div className="sm:col-span-2"><button className="btn">Save my name and signature</button></div>
      </form>

      <form action={saveRates} className="space-y-4">
        <section className="card space-y-3">
          <h2 className="h2">SSS</h2>
          <div className="grid gap-3 sm:grid-cols-4">
            <Num name="sss_employee_rate" label="Employee share" value={r.sssEmployeeRate} std={d.sssEmployeeRate} percent disabled={ro} />
            <Num name="sss_employer_rate" label="Employer share" value={r.sssEmployerRate} std={d.sssEmployerRate} percent disabled={ro} />
            <Num name="sss_min_msc" label="Minimum salary credit" value={r.sssMinMsc} std={d.sssMinMsc} disabled={ro} />
            <Num name="sss_max_msc" label="Maximum salary credit" value={r.sssMaxMsc} std={d.sssMaxMsc} disabled={ro} />
          </div>
        </section>
        <section className="card space-y-3">
          <h2 className="h2">PhilHealth</h2>
          <div className="grid gap-3 sm:grid-cols-4">
            <Num name="philhealth_rate" label="Premium rate (split 50/50)" value={r.philhealthRate} std={d.philhealthRate} percent disabled={ro} />
            <Num name="philhealth_floor" label="Salary floor" value={r.philhealthFloor} std={d.philhealthFloor} disabled={ro} />
            <Num name="philhealth_ceiling" label="Salary ceiling" value={r.philhealthCeiling} std={d.philhealthCeiling} disabled={ro} />
          </div>
        </section>
        <section className="card space-y-3">
          <h2 className="h2">Pag-IBIG</h2>
          <div className="grid gap-3 sm:grid-cols-4">
            <Num name="pagibig_employee_rate" label="Employee share" value={r.pagibigEmployeeRate} std={d.pagibigEmployeeRate} percent disabled={ro} />
            <Num name="pagibig_employer_rate" label="Employer share" value={r.pagibigEmployerRate} std={d.pagibigEmployerRate} percent disabled={ro} />
            <Num name="pagibig_max_salary" label="Maximum fund salary" value={r.pagibigMaxSalary} std={d.pagibigMaxSalary} disabled={ro} />
          </div>
        </section>
        <section className="card space-y-3">
          <h2 className="h2">When contributions and tax are deducted</h2>
          <div className="max-w-xl">
            <label className="label" htmlFor="contribution_schedule">SSS, PhilHealth, Pag-IBIG and withholding tax</label>
            <select className="input" id="contribution_schedule" name="contribution_schedule"
              defaultValue={settings?.contribution_schedule ?? "same_month_30th"} disabled={ro}>
              <option value="same_month_30th">On the 30th, for the same month (1st + 2nd cutoff)</option>
              <option value="prev_month_15th">On the 15th, for the previous month (last month&apos;s 15th + 30th)</option>
            </select>
            {ro ? <LockNote /> : (
              <p className="mt-0.5 text-xs text-slate-400">
                Based on the month&apos;s net salary (after absences, lates and undertime; holiday pay not included).
              </p>
            )}
          </div>
        </section>
        <section className="card grid gap-3 sm:grid-cols-4">
          <h2 className="h2 sm:col-span-4">Day rate, overtime, late and undertime</h2>
          <div>
            <label className="label" htmlFor="ot_rate_per_hour">Overtime pay rate per hour (₱)</label>
            <input className="input" id="ot_rate_per_hour" name="ot_rate_per_hour" type="number" step="0.01" min={0}
              defaultValue={settings?.ot_rate_per_hour ?? 75} disabled={ro} required />
            {ro ? <LockNote /> : <p className="mt-0.5 text-xs text-slate-400">Standard: ₱75 (₱480 ÷ 8 hours × 125%)</p>}
          </div>
          <div>
            <label className="label" htmlFor="minimum_wage">Regional daily minimum wage (₱)</label>
            <input className="input" id="minimum_wage" name="minimum_wage" type="number" step="0.01" min={0}
              defaultValue={settings?.minimum_wage ?? 480} disabled={ro} required />
            {ro ? <LockNote /> : <p className="mt-0.5 text-xs text-slate-400">Bicol (Region V): ₱480 from Dec 1, 2026</p>}
          </div>
          <div>
            <label className="label" htmlFor="unpaid_hours">Unpaid hours per day (break)</label>
            <input className="input" id="unpaid_hours" name="unpaid_hours" type="number" step="0.25" min={0} max={4}
              defaultValue={Number(settings?.unpaid_break_minutes ?? 120) / 60} disabled={ro} required />
            {ro ? <LockNote /> : <p className="mt-0.5 text-xs text-slate-400">Standard: 2 hours (7:30 AM to 5:30 PM = 8 paid hours)</p>}
          </div>
          <div className="sm:col-span-4">
            <div className="label">Late deductions (minutes late after the shift start)</div>
            <div className="space-y-2">
              {[0, 1, 2, 3].map((i) => {
                const t = lateTiers[i];
                return (
                  <div key={i} className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="w-14 text-slate-500">{i < 3 ? `Tier ${i + 1}` : "Extra"}</span>
                    <input className="input w-20" name={`late_from_${i}`} type="number" min={1} defaultValue={t?.from ?? ""} disabled={ro} aria-label="From minutes" />
                    <span>to</span>
                    <input className="input w-20" name={`late_to_${i}`} type="number" min={1} defaultValue={t?.to ?? ""} disabled={ro} aria-label="To minutes" />
                    <span>minutes: minus ₱</span>
                    <input className="input w-24" name={`late_amount_${i}`} type="number" min={0} step="0.01" defaultValue={t?.amount ?? ""} disabled={ro} aria-label="Deduction" />
                  </div>
                );
              })}
            </div>
            {ro ? <LockNote /> : (
              <p className="mt-1 text-xs text-slate-400">
                Standard: 1–30 min ₱50, 31–60 min ₱100, 61–70 min ₱200. Late = time in after the shift start in the employee profile (7:31 for a 7:30 shift). Leave a row empty to remove it.
                Late beyond the last tier is deducted like undertime (day rate ÷ 8 per hour late).
              </p>
            )}
          </div>
          <p className="text-sm text-slate-600 sm:col-span-4">
            Undertime (leaving before the shift ends) is deducted automatically at day rate ÷ 8 for every hour short. No approval needed.
          </p>
          <p className="text-sm text-slate-600 sm:col-span-4">
            Employees whose day rate is at or below the minimum wage are minimum wage earners: no withholding tax on
            their basic pay, overtime and holiday pay. SSS, PhilHealth and Pag-IBIG are still deducted at the usual rates.
            Overtime is paid only after a super admin approves it on the Payroll page.
          </p>
        </section>
        <section className="card grid gap-3 sm:grid-cols-4">
          <h2 className="h2 sm:col-span-4">13th month pay</h2>
          <div>
            <label className="label" htmlFor="thirteenth_month_month">Release month</label>
            <select className="input" id="thirteenth_month_month" name="thirteenth_month_month"
              defaultValue={settings?.thirteenth_month_month ?? 12} disabled={ro}>
              {MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
            </select>
            {ro && <LockNote />}
          </div>
          <div>
            <label className="label" htmlFor="thirteenth_month_cutoff">Payday</label>
            <select className="input" id="thirteenth_month_cutoff" name="thirteenth_month_cutoff"
              defaultValue={settings?.thirteenth_month_cutoff ?? 1} disabled={ro}>
              <option value={1}>15th</option>
              <option value={2}>30th</option>
            </select>
            {ro && <LockNote />}
          </div>
          <p className="text-sm text-slate-600 sm:col-span-2 sm:self-center">
            Added automatically to that payroll for employees marked eligible. Prorated: basic pay earned this
            year ÷ 12. The first ₱90,000 is tax-free.
          </p>
        </section>
        <section className="card grid gap-3 sm:grid-cols-4">
          <h2 className="h2 sm:col-span-4">Printing and security</h2>
          <div>
            <label className="label" htmlFor="paper_size">Paper size for printing</label>
            <select className="input" id="paper_size" name="paper_size" defaultValue={paperOf(settings?.paper_size)} disabled={ro}>
              <option value="short">{PAPER.short.label}</option>
              <option value="long">{PAPER.long.label}</option>
            </select>
            {ro ? <LockNote /> : <p className="mt-0.5 text-xs text-slate-400">Used by payslips, 201 files, memos and reports</p>}
          </div>
          <div>
            <label className="label" htmlFor="payment_mode">Mode of payment printed on payslips</label>
            <input className="input" id="payment_mode" name="payment_mode" defaultValue={settings?.payment_mode ?? "Cash"} disabled={ro} />
            {ro && <LockNote />}
          </div>
          <div>
            <label className="label" htmlFor="idle_logout_minutes">Sign out after inactivity (minutes)</label>
            <input className="input" id="idle_logout_minutes" name="idle_logout_minutes" type="number" min={1} max={480}
              defaultValue={settings?.idle_logout_minutes ?? 5} disabled={ro} required />
            {ro ? <LockNote /> : <p className="mt-0.5 text-xs text-slate-400">Standard: 5 minutes</p>}
          </div>
        </section>
        {isSuper && (
          <div className="flex gap-2">
            <button className="btn">Save settings</button>
            <button className="btn-secondary" formAction={resetRates} formNoValidate>Reset rates to standard</button>
          </div>
        )}
      </form>

      <form action={saveBranches} className="card space-y-3">
        <div>
          <h2 className="h2">Branches</h2>
          <p className="text-sm text-slate-600">The address and TIN print under the BTTC logo on that branch&apos;s payslips.</p>
        </div>
        {branches.map((b) => (
          <div key={b.id} className="grid gap-3 border-t border-slate-100 pt-3 sm:grid-cols-6">
            <div className="sm:col-span-1">
              <label className="label" htmlFor={`name_${b.id}`}>Branch</label>
              <input className="input" id={`name_${b.id}`} name={`name_${b.id}`} defaultValue={b.name} required disabled={ro} />
            </div>
            <div className="sm:col-span-3">
              <label className="label" htmlFor={`address_${b.id}`}>Address</label>
              <input className="input" id={`address_${b.id}`} name={`address_${b.id}`} defaultValue={b.address}
                placeholder="e.g. Vinzons Ave., Daet, Camarines Norte" disabled={ro} />
            </div>
            <div className="sm:col-span-2">
              <label className="label" htmlFor={`tin_${b.id}`}>TIN</label>
              <input className="input" id={`tin_${b.id}`} name={`tin_${b.id}`} defaultValue={b.tin} placeholder="000-000-000-00000" disabled={ro} />
            </div>
            {ro && <div className="sm:col-span-6 -mt-2"><LockNote /></div>}
          </div>
        ))}
        {isSuper && <button className="btn">Save branches</button>}
      </form>

      {isSuper && (
      <section className="card space-y-3">
        <div>
          <h2 className="h2">Users</h2>
          <p className="text-sm text-slate-600">
            <b>Admins</b> log attendance, prepare payroll and request employee changes, and only see their own branch.{" "}
            <b>Super admins</b> see every branch, approve changes and payroll, and manage settings.
          </p>
        </div>
        <div className="overflow-x-auto">
        <table className="table">
          <thead><tr><th>Email</th><th>Role</th><th>Branch</th><th>Status</th><th>Last sign-in</th>{isSuper && <th />}</tr></thead>
          <tbody>
            {users.map((u) => {
              const me = u.email === email;
              return (
                <tr key={u.user_id} className="align-top">
                  <td>{u.email}{me && <span className="ml-1 text-xs text-slate-400">(you)</span>}</td>
                  <td>{u.role === "super_admin" ? "Super admin" : "Admin"}</td>
                  <td>
                    {u.role === "super_admin" ? <span className="text-slate-500">All branches</span>
                      : isSuper ? (
                        <form action={setUserBranch.bind(null, u.user_id)} className="flex items-center gap-1">
                          <select className="input py-1 text-sm" name="branch_id" defaultValue={u.branch_id ?? ""}>
                            <option value="" disabled>Choose…</option>
                            {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                          </select>
                          <button className="link text-xs">Set</button>
                        </form>
                      ) : (branches.find((b) => b.id === u.branch_id)?.name ?? "Not assigned")}
                  </td>
                  <td>
                    {u.confirmed ? <span className="badge bg-green-100 text-green-800">Active</span> : (
                      <div className="flex items-center gap-2">
                        <span className="badge bg-amber-100 text-amber-800">Invite sent</span>
                        {isSuper && <form action={confirmUser.bind(null, u.user_id)}><button className="link text-xs">Confirm now</button></form>}
                      </div>
                    )}
                  </td>
                  <td className="whitespace-nowrap text-xs text-slate-500">
                    {u.last_sign_in_at ? new Date(u.last_sign_in_at).toLocaleString("en-PH", { timeZone: "Asia/Manila" }) : "Never"}
                  </td>
                  {isSuper && (
                    <td>
                      <details className="relative text-xs">
                        <summary className="link cursor-pointer list-none">Manage</summary>
                        <div className="absolute right-0 z-10 mt-2 w-64 space-y-2 rounded-lg border border-slate-200 bg-white p-3 shadow-lg">
                          <form action={sendPasswordReset.bind(null, u.email)}>
                            <button className="btn-secondary w-full justify-center">
                              {u.confirmed ? "Email a password reset link" : "Resend invite email"}
                            </button>
                          </form>
                          <p className="text-[11px] text-slate-500">They choose their own password from the link.</p>
                          {!me && (
                            <>
                              <form action={setRole.bind(null, u.user_id, u.role === "super_admin" ? "admin" : "super_admin")}>
                                <button className="link">{u.role === "super_admin" ? "Make admin" : "Make super admin"}</button>
                              </form>
                              <form action={setRole.bind(null, u.user_id, "remove")}>
                                <button className="text-red-600 hover:underline">Remove access</button>
                              </form>
                            </>
                          )}
                        </div>
                      </details>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
        </div>

        {isSuper ? (
          <form action={createUser} className="grid gap-3 rounded-lg border border-red-100 bg-red-50/40 p-4 sm:grid-cols-6">
            <h3 className="font-semibold sm:col-span-6">Add a user</h3>
            <div className="sm:col-span-3">
              <label className="label" htmlFor="new_email">Email</label>
              <input className="input" id="new_email" name="email" type="email" required autoComplete="off" autoCapitalize="none" />
            </div>
            <div>
              <label className="label" htmlFor="new_role">Role</label>
              <select className="input" id="new_role" name="role" defaultValue="admin">
                <option value="admin">Admin</option>
                <option value="super_admin">Super admin</option>
              </select>
            </div>
            <div>
              <label className="label" htmlFor="new_branch">Branch</label>
              <select className="input" id="new_branch" name="branch_id" defaultValue={branch?.id}>
                {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </div>
            <div className="flex items-end"><button className="btn w-full justify-center">Send invite</button></div>
            <p className="text-xs text-slate-500 sm:col-span-6">
              We email them a link to set their own password. Opening it confirms their email. Links expire after a day;
              use Manage → Resend invite email if needed.
            </p>
          </form>
        ) : null}
      </section>
      )}

      <section className="card space-y-2">
        <h2 className="h2">Deleted records</h2>
        <table className="table">
          <thead><tr><th>When</th><th>What</th><th>Details</th><th>By</th></tr></thead>
          <tbody>
            {(deletions ?? []).map((d) => (
              <tr key={d.id}>
                <td className="whitespace-nowrap">{new Date(d.deleted_at).toLocaleString("en-PH", { timeZone: "Asia/Manila" })}</td>
                <td className="capitalize">{d.what}</td><td>{d.description}</td><td>{d.deleted_by}</td>
              </tr>
            ))}
            {!deletions?.length && <tr><td colSpan={4} className="text-slate-500">Nothing deleted.</td></tr>}
          </tbody>
        </table>
      </section>
    </div>
  );
}
