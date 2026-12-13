-- Run after 003_reset_notify.sql (or 002_storage.sql) in the Supabase SQL editor.
alter table educator_profiles
  add column if not exists hourly_fee int check (hourly_fee >= 0),
  add column if not exists currency text not null default 'USD';
