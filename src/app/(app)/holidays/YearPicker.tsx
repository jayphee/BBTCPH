"use client";
import { useRouter } from "next/navigation";
import { useTransition } from "react";

/** Year dropdown: switching it shows that year's holidays right away (the import button follows it). */
export default function YearPicker({ year, years }: { year: number; years: number[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <div>
      <label className="label" htmlFor="year">Year</label>
      <select className="input" id="year" value={year} disabled={pending}
        onChange={(e) => start(() => router.push(`/holidays?year=${e.target.value}`))}>
        {years.map((v) => <option key={v} value={v}>{v}</option>)}
      </select>
    </div>
  );
}
