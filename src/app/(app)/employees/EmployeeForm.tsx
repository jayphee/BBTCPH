import type { Employee } from "@/lib/types";
import { WEEKDAYS } from "@/lib/format";
import { saveEmployee } from "./actions";
import type { Branch } from "@/lib/supabase/server";
import PhotoUpload from "@/components/PhotoUpload";

const DEPARTMENTS = ["GSM", "PUREFOODS", "TAGKAWAYAN"];
import SignaturePad from "@/components/SignaturePad";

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

function Check({ name, label, e, defaultOn }: { name: keyof Employee; label: string; e?: Employee | null; defaultOn?: boolean }) {
  return (
    <label className="flex items-center gap-2 text-sm">
      <input type="checkbox" name={name} defaultChecked={e ? Boolean(e[name]) : Boolean(defaultOn)} /> {label}
    </label>
  );
}

export default function EmployeeForm({ employee: e, error, isSuper = true, branches = [], branchId, media }: {
  employee?: Employee | null; error?: string; isSuper?: boolean; branches?: Branch[]; branchId?: string;
  media?: { photo: string | null; signature: string | null } | null;
}) {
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

      <section className="card grid gap-6 sm:grid-cols-2">
        <h2 className="font-semibold sm:col-span-2">Photo and signature (for the 201 file)</h2>
        <PhotoUpload name="photo" initial={media?.photo} />
        <SignaturePad name="signature" initial={media?.signature} label="Employee signature" />
      </section>

      <section className="card grid gap-3 sm:grid-cols-3">
        <h2 className="font-semibold sm:col-span-3">Employment and pay</h2>
        {isSuper && branches.length > 1 && (
          <div>
            <label className="label" htmlFor="branch_id">Branch</label>
            <select className="input" id="branch_id" name="branch_id" defaultValue={e?.branch_id ?? branchId}>
              {branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </div>
        )}
        <Field name="position" label="Position" e={e} />
        <div>
          <label className="label" htmlFor="department">Department</label>
          <select className="input" id="department" name="department" defaultValue={e?.department ?? ""}>
            <option value="">—</option>
            {[...DEPARTMENTS, ...(e?.department && !DEPARTMENTS.includes(e.department) ? [e.department] : [])].map((d) => <option key={d}>{d}</option>)}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="status">Status</label>
          <select className="input" id="status" name="status" defaultValue={e?.status ?? "active"}>
            <option value="active">Active</option><option value="inactive">Inactive</option>
          </select>
        </div>
        <Field name="hire_date" label="Hire date" e={e} type="date" />
        <Field name="separation_date" label="Separation date" e={e} type="date" />
        <div>
          <label className="label" htmlFor="pay_basis">Pay basis</label>
          <select className="input" id="pay_basis" name="pay_basis" defaultValue={e?.pay_basis ?? "hourly"}>
            <option value="hourly">Hourly (paid for hours worked)</option>
            <option value="monthly">Monthly (fixed salary)</option>
          </select>
        </div>
        <Field name="hourly_rate" label="Hourly rate (₱), if hourly" e={e} type="number" step="0.01" />
        <Field name="monthly_rate" label="Monthly rate (₱), if monthly" e={e} type="number" step="0.01" />
        <div>
          <label className="label" htmlFor="shift_start">Shift start</label>
          <input className="input" id="shift_start" name="shift_start" type="time" defaultValue={e?.shift_start?.slice(0, 5) ?? "08:00"} />
        </div>
        <div>
          <label className="label" htmlFor="shift_end">Shift end</label>
          <input className="input" id="shift_end" name="shift_end" type="time" defaultValue={e?.shift_end?.slice(0, 5) ?? "17:00"} />
        </div>
        <Field name="break_minutes" label="Unpaid break (minutes)" e={e} type="number" />
        <div>
          <label className="label" htmlFor="days_per_year">Work days per year (monthly only, for daily rate)</label>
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
          <Check name="thirteenth_month_eligible" label="Eligible for 13th month pay" e={e} defaultOn />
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

      <div className="flex flex-wrap items-center gap-3">
        <button className="btn" type="submit">{isSuper ? "Save employee" : "Submit for approval"}</button>
        {!isSuper && <p className="text-xs text-slate-500">A super admin must approve this before it takes effect.</p>}
      </div>
    </form>
  );
}
