import { currentAdmin } from "@/lib/supabase/server";
import { DEFAULT_RATES, ratesFromSettings } from "@/lib/payroll";
import { resetRates, saveRates, setRole } from "./actions";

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
    </div>
  );
}

export default async function SettingsPage({ searchParams }: PageProps<"/settings">) {
  const { notice, error } = await searchParams;
  const { supabase, isSuper, email } = await currentAdmin();
  const [{ data: settings }, { data: admins }] = await Promise.all([
    supabase.from("app_settings").select("*").maybeSingle(),
    supabase.from("admins").select("user_id, email, role, created_at").order("created_at"),
  ]);
  const { data: deletions } = await supabase.from("deletion_log").select("*").order("deleted_at", { ascending: false }).limit(20);
  const r = ratesFromSettings(settings);
  const d = DEFAULT_RATES;
  const ro = !isSuper;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="h1">Settings</h1>
        {ro && <p className="text-sm text-slate-600">Only a super admin can change settings.</p>}
      </div>
      {notice && <p className="notice">{String(notice)}</p>}
      {error && <p className="error">{String(error)}</p>}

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
        <section className="card grid gap-3 sm:grid-cols-4">
          <h2 className="h2 sm:col-span-4">Payslip and accounts</h2>
          <div>
            <label className="label" htmlFor="payment_mode">Mode of payment printed on payslips</label>
            <input className="input" id="payment_mode" name="payment_mode" defaultValue={settings?.payment_mode ?? "Cash"} disabled={ro} />
          </div>
          <label className="flex items-center gap-2 text-sm sm:col-span-3">
            <input type="checkbox" name="open_signup" defaultChecked={Boolean(settings?.open_signup)} disabled={ro} />
            Allow anyone to create an admin account from the sign-in page (demo only)
          </label>
        </section>
        {isSuper && (
          <div className="flex gap-2">
            <button className="btn">Save settings</button>
            <button className="btn-secondary" formAction={resetRates} formNoValidate>Reset rates to standard</button>
          </div>
        )}
      </form>

      <section className="card space-y-2">
        <h2 className="h2">Users</h2>
        <p className="text-sm text-slate-600">
          <b>Admins</b> log attendance, prepare payroll and request employee changes. <b>Super admins</b> also approve
          employee changes and payroll, and manage settings.
        </p>
        <table className="table">
          <thead><tr><th>Email</th><th>Role</th><th /></tr></thead>
          <tbody>
            {(admins ?? []).map((a) => (
              <tr key={a.user_id}>
                <td>{a.email}{a.email === email && <span className="ml-1 text-xs text-slate-400">(you)</span>}</td>
                <td>{a.role === "super_admin" ? "Super admin" : "Admin"}</td>
                <td>
                  {isSuper && a.email !== email && (
                    <div className="flex gap-3 text-xs">
                      <form action={setRole.bind(null, a.user_id, a.role === "super_admin" ? "admin" : "super_admin")}>
                        <button className="link">{a.role === "super_admin" ? "Make admin" : "Make super admin"}</button>
                      </form>
                      <form action={setRole.bind(null, a.user_id, "remove")}>
                        <button className="text-red-600 hover:underline">Remove access</button>
                      </form>
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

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
