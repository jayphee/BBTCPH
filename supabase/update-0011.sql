-- Safe to run more than once. Run this if you already ran setup.sql before (and update-0005 to 0010). 201 file photo/signature and memo issuance.
-- 201 employee file (2x2 photo, drawn signature) and memo issuance.

-- Photos and signatures live in their own table so employee lists stay light.
create table if not exists public.employee_media (
  employee_id uuid primary key references public.employees (id) on delete cascade,
  photo text,      -- data:image/jpeg;base64,... (2x2 ID photo, resized in the browser)
  signature text,  -- data:image/png;base64,... (drawn with the mouse or finger)
  updated_at timestamptz not null default now()
);
alter table public.employee_media enable row level security;
drop policy if exists media_read on public.employee_media;
create policy media_read on public.employee_media for select to authenticated
  using (public.employee_in_branch(employee_id));
drop policy if exists media_write on public.employee_media;
create policy media_write on public.employee_media for all to authenticated
  using (public.is_super_admin() and public.employee_in_branch(employee_id))
  with check (public.is_super_admin() and public.employee_in_branch(employee_id));

create or replace function public.log_media_change() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  diff jsonb := '{}';
  requester text := nullif(current_setting('app.requested_by', true), '');
begin
  if new.photo is distinct from (case when tg_op = 'UPDATE' then old.photo end) then
    diff := diff || jsonb_build_object('photo', jsonb_build_array(null, case when new.photo is null then 'removed' else 'updated' end));
  end if;
  if new.signature is distinct from (case when tg_op = 'UPDATE' then old.signature end) then
    diff := diff || jsonb_build_object('signature', jsonb_build_array(null, case when new.signature is null then 'removed' else 'updated' end));
  end if;
  if diff <> '{}' then
    insert into employee_logs (employee_id, action, changes, changed_by, approved_by)
    values (new.employee_id, 'updated', diff, coalesce(requester, current_admin_email()),
            case when requester is not null then current_admin_email() end);
  end if;
  return new;
end $$;
drop trigger if exists employee_media_log on public.employee_media;
create trigger employee_media_log after insert or update on public.employee_media
  for each row execute function public.log_media_change();

-- Approved admin requests may carry a new photo or signature.
create or replace function public.apply_media_from_request() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'approved' and old.status = 'pending' and new.employee_id is not null
     and (new.data ? 'photo' or new.data ? 'signature') then
    perform set_config('app.requested_by', new.requested_by, true);
    insert into public.employee_media (employee_id, photo, signature)
    values (new.employee_id, new.data->>'photo', new.data->>'signature')
    on conflict (employee_id) do update set
      photo = case when new.data ? 'photo' then excluded.photo else employee_media.photo end,
      signature = case when new.data ? 'signature' then excluded.signature else employee_media.signature end,
      updated_at = now();
  end if;
  return new;
end $$;
drop trigger if exists employee_requests_media on public.employee_requests;
create trigger employee_requests_media after update on public.employee_requests
  for each row execute function public.apply_media_from_request();

-- Memos --------------------------------------------------------------------------
create table if not exists public.memos (
  id uuid primary key default gen_random_uuid(),
  memo_no bigint generated always as identity,
  employee_id uuid not null references public.employees (id) on delete cascade,
  memo_date date not null default current_date,
  kind text not null default 'General',
  subject text not null,
  body text not null,
  issued_by_name text not null,
  issued_by_position text,
  issuer_signature text,
  employee_signature text,
  acknowledged_at timestamptz,
  created_by text not null default public.current_admin_email(),
  created_at timestamptz not null default now()
);
create index if not exists memos_employee_id_idx on public.memos (employee_id);
alter table public.memos enable row level security;
drop policy if exists memos_read on public.memos;
create policy memos_read on public.memos for select to authenticated using (public.employee_in_branch(employee_id));
drop policy if exists memos_insert on public.memos;
create policy memos_insert on public.memos for insert to authenticated with check (public.employee_in_branch(employee_id));
drop policy if exists memos_update on public.memos;
create policy memos_update on public.memos for update to authenticated
  using (public.employee_in_branch(employee_id)) with check (public.employee_in_branch(employee_id));
drop policy if exists memos_delete on public.memos;
create policy memos_delete on public.memos for delete to authenticated
  using (public.is_super_admin() and public.employee_in_branch(employee_id));
