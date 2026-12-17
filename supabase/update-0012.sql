-- Safe to run more than once. Run this if you already ran setup.sql before (and update-0005 to 0011). Saved user signatures, memo approval flow, fingerprint uploads.
-- Saved signatures for users, memo approval flow, signature dates, fingerprint attendance uploads.

-- Each admin / super admin keeps their own name, position and signature ------------
alter table public.admins
  add column if not exists full_name text,
  add column if not exists position text,
  add column if not exists signature text,
  add column if not exists signature_date timestamptz;

create or replace function public.update_my_profile(p_name text, p_position text, p_signature text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Not allowed'; end if;
  update public.admins set
    full_name = nullif(trim(p_name), ''),
    position = nullif(trim(p_position), ''),
    signature_date = case when p_signature is distinct from signature then
                       case when nullif(p_signature, '') is null then null else now() end
                     else signature_date end,
    signature = nullif(p_signature, '')
  where user_id = auth.uid();
end $$;

-- Employee signature date ----------------------------------------------------------
alter table public.employee_media add column if not exists signature_date timestamptz;
update public.employee_media set signature_date = updated_at where signature is not null and signature_date is null;
create or replace function public.stamp_media_signature() returns trigger
language plpgsql as $$
begin
  if new.signature is distinct from (case when tg_op = 'UPDATE' then old.signature end) then
    new.signature_date := case when new.signature is null then null else now() end;
  end if;
  return new;
end $$;
drop trigger if exists employee_media_stamp on public.employee_media;
create trigger employee_media_stamp before insert or update on public.employee_media
  for each row execute function public.stamp_media_signature();

-- Memo flow: pending (waiting for approval) -> approved (waiting to print) -> printed (waiting for signature) -> signed
alter table public.memos
  add column if not exists issued_by_email text,
  add column if not exists issuer_signed_at timestamptz,
  add column if not exists approved_by_name text,
  add column if not exists approved_by_position text,
  add column if not exists approver_signature text,
  add column if not exists approved_by text,
  add column if not exists approved_at timestamptz,
  add column if not exists review_note text,
  add column if not exists printed_at timestamptz,
  add column if not exists printed_by text,
  add column if not exists signed_marked_by text;
-- Existing memos (from before approvals) count as approved; runs only the first time.
do $$
begin
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'memos' and column_name = 'status') then
    alter table public.memos add column status text not null default 'pending';
    update public.memos set
      status = case when acknowledged_at is not null then 'signed' else 'approved' end,
      issuer_signed_at = coalesce(issuer_signed_at, created_at),
      issued_by_email = coalesce(issued_by_email, created_by);
  end if;
end $$;
alter table public.memos drop constraint if exists memos_status_check;
alter table public.memos add constraint memos_status_check check (status in ('pending', 'rejected', 'approved', 'printed', 'signed'));

create or replace function public.guard_memo_flow() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status is distinct from old.status then
    if old.status = 'pending' and new.status in ('approved', 'rejected') and not public.is_super_admin() then
      raise exception 'Only a super admin can approve or reject memos';
    end if;
    if old.status in ('pending', 'rejected') and new.status in ('printed', 'signed') then
      raise exception 'The memo must be approved first';
    end if;
  end if;
  if (new.approved_by is distinct from old.approved_by or new.approver_signature is distinct from old.approver_signature)
     and not public.is_super_admin() then
    raise exception 'Only a super admin can approve memos';
  end if;
  return new;
end $$;
drop trigger if exists memos_guard on public.memos;
create trigger memos_guard before update on public.memos for each row execute function public.guard_memo_flow();

-- Fingerprint attendance uploads -------------------------------------------------
create table if not exists public.attendance_uploads (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null default public.current_branch() references public.branches (id) on delete cascade,
  file_name text,
  period_start date,
  period_end date,
  employees int not null default 0,
  added int not null default 0,
  skipped int not null default 0,
  notes jsonb not null default '[]',
  uploaded_by text not null default public.current_admin_email(),
  uploaded_at timestamptz not null default now()
);
create index if not exists attendance_uploads_branch_id_uploaded_at_idx on public.attendance_uploads (branch_id, uploaded_at desc);
alter table public.attendance_uploads enable row level security;
drop policy if exists uploads_read on public.attendance_uploads;
create policy uploads_read on public.attendance_uploads for select to authenticated
  using (branch_id = (select public.current_branch()));
drop policy if exists uploads_insert on public.attendance_uploads;
create policy uploads_insert on public.attendance_uploads for insert to authenticated
  with check (public.is_admin() and branch_id = (select public.current_branch()));
