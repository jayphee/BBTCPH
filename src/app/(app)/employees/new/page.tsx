import EmployeeForm from "../EmployeeForm";
import { currentAdmin } from "@/lib/supabase/server";

export default async function NewEmployeePage({ searchParams }: PageProps<"/employees/new">) {
  const { error } = await searchParams;
  const { supabase, isSuper, branch, branches } = await currentAdmin();
  const { data: wage } = await supabase.from("app_settings").select("minimum_wage").maybeSingle();
  return (
    <div className="space-y-4">
      <h1 className="h1">Add employee{branch && <span className="text-slate-400"> · {branch.name}</span>}</h1>
      {!isSuper && <p className="text-sm text-slate-600">New employees are added after the super admin approves them.</p>}
      <EmployeeForm error={error as string | undefined} isSuper={isSuper} branches={branches} branchId={branch?.id} minimumWage={Number(wage?.minimum_wage ?? 480)} />
    </div>
  );
}
