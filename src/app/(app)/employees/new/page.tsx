import EmployeeForm from "../EmployeeForm";
import { currentAdmin } from "@/lib/supabase/server";

export default async function NewEmployeePage({ searchParams }: PageProps<"/employees/new">) {
  const { error } = await searchParams;
  const { isSuper } = await currentAdmin();
  return (
    <div className="space-y-4">
      <h1 className="h1">Add employee</h1>
      {!isSuper && <p className="text-sm text-slate-600">New employees are added after the super admin approves them.</p>}
      <EmployeeForm error={error as string | undefined} isSuper={isSuper} />
    </div>
  );
}
