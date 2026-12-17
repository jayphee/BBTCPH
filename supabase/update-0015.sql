-- Safe to run more than once. Run this after update-0014. Locks each employee to the branch where they were created.
-- An employee's branch is fixed when they are created. Safe to run more than once.
create or replace function public.lock_employee_branch() returns trigger
language plpgsql as $$
begin
  if new.branch_id is distinct from old.branch_id then
    raise exception 'An employee''s branch can''t be changed. Create the employee in the other branch instead.';
  end if;
  return new;
end $$;
drop trigger if exists employees_lock_branch on public.employees;
create trigger employees_lock_branch before update on public.employees
  for each row execute function public.lock_employee_branch();
