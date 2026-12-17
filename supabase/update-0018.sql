-- Safe to run more than once. Run this after update-0017. Paper size setting (short or long) for printing.
-- Paper size for all printing: short (8.5 x 11 in) or long (8.5 x 13 in). Safe to run more than once.
alter table public.app_settings add column if not exists paper_size text not null default 'short';
alter table public.app_settings drop constraint if exists app_settings_paper_size_check;
alter table public.app_settings add constraint app_settings_paper_size_check check (paper_size in ('short', 'long'));
