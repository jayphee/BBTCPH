import type { Employee } from "@/lib/types";
import { WEEKDAYS } from "@/lib/format";
import { saveEmployee } from "./actions";

function Field({ name, label, e, type = "text", required, step }: {
  name: keyof Employee; label: string; e?: Employee | null; type?: string; required?: boolean; step?: string;
}) {
  return (
    <div>
      <label className="label" htmlFor={name}>{label}{required && " *"}</label>
      <input className="input" id={name} name={name} type={type} step={step} required={required}
        defaultValue={(e?.[name] as string | number | null) ?? ""} />
    </div>
  );
}

function Check({ name, label, e }: { name: keyof Employee; label: string; e?: Employee | null }) {
  return (
    <label className="flex items-center gap-2 text-sm">
      <input type="checkbox" name={name} defaultChecked={Boolean(e?.[name])} /> {label}
    </label>
  );
}

export default function EmployeeForm({ employee: e, error }: { employee?: Employee | null; error?: string }) {
  return (
    <form action={saveEmployee.bind(null, e?.id ?? null)} className="space-y-4">
      {error && <p className="rounded bg-red-50 p-2 text-sm text-red-700">{error}</p>}
      <section className="card grid gap-3 sm:grid-cols-3">
        <h2 className="font-semibold sm:col-span-3">Personal information</h2>
        <Field name="employee_no" label="Employee no." e={e} required />
        <Field name="last_name" label="Last name" e={e} required />
        <Field name="first_name" label="First name" e={e} required />
        <Field name="middle_name" label="Middle name" e={e} />
        <Field name="birth_date" label="Birth date" e={e} type="date" />
        <div>
          <label className="label" htmlFor="gender">Gender</label>
          <select className="input" id="gender" name="gender" defaultValue={e?.gender ?? ""}>
            <option value="">-</option><option>Male</option><option>Female</option>
          </select>
        </div>
        <div>
          <label className="label" htmlFor="civil_status">Civil status</label>
          <select className="input" id="civil_status" name="civil_status" defaultValue={e?.civil_status ?? ""}>
            <option value="">-</option><option>Single</option><option>Married</option><option>Widowed</option><option>Separated</option>
          </select>
        </div>
        <Field name="phone" label="Phone" e={e} />
        <Field name="email" label="Email" e={e} type="email" />
        <div className="sm:col-span-3"><Field name="address" label="Address" e={e} /></div>
        <Field name="emergency_contact_name" label="Emergency contact" e={e} />
        <Field name="emergency_contact_phone" label="Emergency contact phone" e={e} />
      </section>

      <section className="card grid gap-3 sm:grid-cols-3">
        <h2 className="font-semibold sm:col-span-3">Employment and pay</h2>
        <Field name="position" label="Position" e={e} />
        <Field name="department" label="Department" e={e} />
        <div>
          <label className="label" htmlFor="status">Status</label>
          <select className="input" id="status" name="status" defaultValue={e?.status ?? "active"}>
            <option value="active">Active</option><option value="inactive">Inactive</option>
          </select>
        </div>
        <Field name="hire_date" label="Hire date" e={e} type="date" />
        <Field name="separation_date" label="Separation date" e={e} type="date" />
        <Field name="monthly_rate" label="Monthly rate (₱)" e={e} type="number" step="0.01" required />
        <div>
          <label className="label" htmlFor="days_per_year">Work days per year (for daily rate)</label>
          <select className="input" id="days_per_year" name="days_per_year" defaultValue={e?.days_per_year ?? 313}>
            <option value={313}>313 (6 days a week)</option>
            <option value={261}>261 (5 days a week)</option>
            <option value={365}>365 (paid every day, incl. rest days)</option>
          </select>
        </div>
        <div>
          <label className="label" htmlFor="rest_day">Rest day</label>
          <select className="input" id="rest_day" name="rest_day" defaultValue={e?.rest_day ?? 0}>
            {WEEKDAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}
          </select>
        </div>
        <div className="space-y-1 sm:col-span-3">
          <Check name="tax_exempt" label="Exempt from withholding tax (e.g. minimum wage earner)" e={e} />
          <Check name="no_sss" label="No SSS contribution" e={e} />
          <Check name="no_philhealth" label="No PhilHealth contribution" e={e} />
          <Check name="no_pagibig" label="No Pag-IBIG contribution" e={e} />
        </div>
      </section>

      <section className="card grid gap-3 sm:grid-cols-3">
        <h2 className="font-semibold sm:col-span-3">Government IDs and bank</h2>
        <Field name="sss_no" label="SSS no." e={e} />
        <Field name="philhealth_no" label="PhilHealth no." e={e} />
        <Field name="pagibig_no" label="Pag-IBIG no." e={e} />
        <Field name="tin" label="TIN" e={e} />
        <Field name="bank_name" label="Bank" e={e} />
        <Field name="bank_account_no" label="Bank account no." e={e} />
        <div className="sm:col-span-3">
          <label className="label" htmlFor="notes">Notes</label>
          <textarea className="input" id="notes" name="notes" rows={3} defaultValue={e?.notes ?? ""} />
        </div>
      </section>

      <button className="btn" type="submit">Save employee</button>
    </form>
  );
}
