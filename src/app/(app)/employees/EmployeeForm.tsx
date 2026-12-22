import type { Employee } from "@/lib/types";
import { WEEKDAYS } from "@/lib/format";
import { saveEmployee } from "./actions";
import { MAX_LEN } from "@/lib/fields";
import DayRateField from "./DayRateField";
import type { Branch } from "@/lib/supabase/server";
import PhotoUpload from "@/components/PhotoUpload";

import { DEPARTMENTS, employeeDepartments } from "@/lib/departments";
import SignaturePad from "@/components/SignaturePad";

function Field({ name, label, e, type = "text", required, step }: {
  name: keyof Employee; label: string; e?: Employee | null; type?: string; required?: boolean; step?: string;
}) {
  return (
    <div>
      <label className="label" htmlFor={name}>{label}{required && " *"}</label>
      <input className="input" id={name} name={name} type={type} step={step} required={required}
        maxLength={MAX_LEN[name]} defaultValue={(e?.[name] as string | number | null) ?? ""} />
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

export default function EmployeeForm({ employee: e, error, isSuper = true, branches = [], branchId, media, minimumWage = 480, readOnly = false }: {
  employee?: Employee | null; error?: string; isSuper?: boolean; branches?: Branch[]; branchId?: string; readOnly?: boolean;
  media?: { photo: string | null; signature: string | null } | null; minimumWage?: number;
}) {
  return (
    <form action={saveEmployee.bind(null, e?.id ?? null)} className="space-y-4">
      {error && <p className="rounded bg-red-50 p-2 text-sm text-red-700">{error}</p>}
      {/* A disabled fieldset shows every value but locks all inputs (used for terminated / separated employees). */}
      <fieldset disabled={readOnly} className="space-y-4 disabled:[&_.input]:bg-slate-50 disabled:[&_.input]:text-slate-700">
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
        <PhotoUpload name="photo" initial={media?.photo} readOnly={readOnly} />
        <SignaturePad name="signature" initial={media?.signature} label="Employee signature" readOnly={readOnly} />
      </section>

      <section className="card grid gap-3 sm:grid-cols-3">
        <h2 className="font-semibold sm:col-span-3">Employment and pay</h2>
        <div>
          <label className="label">Branch</label>
          <div className="input bg-slate-50 text-slate-600">
            {branches.find((b) => b.id === (e?.branch_id ?? branchId))?.name ?? "This branch"}
          </div>
          <p className="mt-0.5 text-xs text-slate-400">Set when the employee is created. It can&apos;t be changed.</p>
        </div>
        <Field name="position" label="Position" e={e} />
        <div>
          <div className="label">Department(s) *</div>
          <div className="flex flex-wrap gap-x-4 gap-y-1 py-1.5 text-sm">
            {[...DEPARTMENTS, ...employeeDepartments(e ?? { department: null }).filter((d) => !(DEPARTMENTS as readonly string[]).includes(d))].map((d) => (
              <label key={d} className="inline-flex items-center gap-1.5">
                <input type="checkbox" name="departments" value={d} defaultChecked={employeeDepartments(e ?? { department: null }).includes(d)} />
                {d}
              </label>
            ))}
          </div>
          <p className="mt-0.5 text-xs text-slate-400">Tick every department this person works in. With more than one, the department is chosen for each day in Attendance.</p>
        </div>
        <div>
          <label className="label" htmlFor="status">Status</label>
          <select className="input" id="status" name="status" defaultValue={e?.status ?? "active"}>
            <option value="active">Active</option><option value="inactive">Inactive</option>
            {readOnly && e?.status === "terminated" && <option value="terminated">Terminated</option>}
            {readOnly && e?.status === "separated" && <option value="separated">Separated</option>}
          </select>
        </div>
        <Field name="hire_date" label="Hire date" e={e} type="date" />
        <div>
          <label className="label" htmlFor="separation_date_view">Separation / Termination date</label>
          <input className="input cursor-not-allowed bg-slate-50 text-slate-500" id="separation_date_view" readOnly disabled
            value={e?.separation_date ?? ""} placeholder="Set automatically" type={e?.separation_date ? "date" : "text"} />
          <p className="mt-1 text-xs text-slate-500">Filled in by the system when the employee resigns or is terminated.</p>
        </div>
        {e?.rehire_date && (
          <div>
            <label className="label" htmlFor="rehire_date_view">Rehire date</label>
            <input className="input cursor-not-allowed bg-slate-50 text-slate-500" id="rehire_date_view" readOnly disabled value={e.rehire_date} type="date" />
            <p className="mt-1 text-xs text-slate-500">
              Set when the employee was rehired.
              {e.previous_separation_date && ` Not paid from the day after ${e.previous_separation_date} until this date.`}
            </p>
          </div>
        )}
        <DayRateField initial={Number(e?.daily_rate ?? minimumWage)} minimumWage={minimumWage} />
        <div>
          <label className="label" htmlFor="savings">Savings (₱)</label>
          <input className="input" id="savings" name="savings" type="number" step="0.01" min="0"
            defaultValue={Number(e?.savings ?? 0) || ""} placeholder="0.00" />
          <p className="mt-1 text-xs text-slate-500">Current balance. Also editable on the Savings page.</p>
        </div>
        <div>
          <label className="label" htmlFor="savings_per_payday">Savings deducted per payday (₱)</label>
          <input className="input" id="savings_per_payday" name="savings_per_payday" type="number" step="0.01" min="0"
            defaultValue={Number(e?.savings_per_payday ?? 0) || ""} placeholder="0.00" />
          <p className="mt-1 text-xs text-slate-500">Taken from every payslip and added to the savings balance when the payroll is approved. Leave blank for none.</p>
        </div>
        <div>
          <label className="label" htmlFor="daily_allowance">Daily allowance (₱)</label>
          <input className="input" id="daily_allowance" name="daily_allowance" type="number" step="0.01" min="0"
            defaultValue={Number(e?.daily_allowance ?? 0) || ""} placeholder="0.00" />
          <p className="mt-1 text-xs text-slate-500">Paid for each day worked (half for a half day), not taxed.</p>
        </div>
        <div>
          <label className="label" htmlFor="shift_start">Shift start</label>
          <input className="input" id="shift_start" name="shift_start" type="time" defaultValue={e?.shift_start?.slice(0, 5) ?? "07:30"} />
        </div>
        <div>
          <label className="label" htmlFor="shift_end">Shift end</label>
          <input className="input" id="shift_end" name="shift_end" type="time" defaultValue={e?.shift_end?.slice(0, 5) ?? "17:30"} />
        </div>
        <div>
          <label className="label" htmlFor="rest_day">Rest day</label>
          <select className="input" id="rest_day" name="rest_day" defaultValue={e?.rest_day ?? 0}>
            {WEEKDAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}
          </select>
        </div>
        <div className="space-y-1 sm:col-span-3">
          <Check name="thirteenth_month_eligible" label="Eligible for 13th month pay" e={e} defaultOn />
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
          <textarea className="input" id="notes" name="notes" rows={3} maxLength={MAX_LEN.notes} defaultValue={e?.notes ?? ""} />
          <p className="mt-0.5 text-xs text-slate-400">Up to {MAX_LEN.notes} characters (printed on the 201 file).</p>
        </div>
      </section>

      </fieldset>
      {!readOnly && <div className="flex flex-wrap items-center gap-3">
        <button className="btn" type="submit">{isSuper ? "Save employee" : "Submit for approval"}</button>
        {!isSuper && <p className="text-xs text-slate-500">A super admin must approve this before it takes effect.</p>}
      </div>}
    </form>
  );
}
