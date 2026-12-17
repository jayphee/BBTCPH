"use client";
import { useState } from "react";

/** Day rate input plus a read-only "minimum wage earner" box that follows the rate and the minimum wage in Settings. */
export default function DayRateField({ initial, minimumWage }: { initial: number; minimumWage: number }) {
  const [rate, setRate] = useState(String(initial));
  const n = Number(rate);
  const mwe = rate !== "" && Number.isFinite(n) && n <= minimumWage;
  return (
    <>
      <div>
        <label className="label" htmlFor="daily_rate">Day rate (₱) *</label>
        <input className="input" id="daily_rate" name="daily_rate" type="number" step="0.01" min={0} required
          value={rate} onChange={(ev) => setRate(ev.target.value)} />
        <p className="mt-0.5 text-xs text-slate-400">Minimum wage in Settings: ₱{minimumWage.toFixed(2)}. Paid per hour worked: day rate ÷ 8.</p>
      </div>
      <div className="sm:col-span-2 sm:self-center">
        <label className="flex cursor-not-allowed items-center gap-2 text-sm">
          <input type="checkbox" checked={mwe} disabled readOnly aria-label="Minimum wage earner" />
          <span>
            Minimum wage earner: no withholding tax
            <span className="block text-xs text-slate-500">
              {mwe
                ? `Set automatically because the day rate is at or below ₱${minimumWage.toFixed(2)}.`
                : `Not a minimum wage earner: the day rate is above ₱${minimumWage.toFixed(2)}, so tax is withheld when due.`}
            </span>
          </span>
        </label>
      </div>
    </>
  );
}
