import EmployeeForm from "../EmployeeForm";

export default async function NewEmployeePage({ searchParams }: PageProps<"/employees/new">) {
  const { error } = await searchParams;
  return (
    <div className="space-y-4">
      <h1 className="h1">Add employee</h1>
      <EmployeeForm error={error as string | undefined} />
    </div>
  );
}
