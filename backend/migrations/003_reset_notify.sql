-- Run after 002_storage.sql.
create table if not exists password_resets (
  token_hash text primary key,            -- we store only a hash; the raw token exists only in the email link
  user_id uuid not null references users(id) on delete cascade,
  expires_at timestamptz not null
);
alter table password_resets enable row level security;

-- Sessions issued before this time stop working (set on password reset).
alter table users add column if not exists password_changed_at timestamptz not null default now();
