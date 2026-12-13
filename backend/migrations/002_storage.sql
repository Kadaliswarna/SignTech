-- Run after schema.sql in the Supabase SQL editor.

create table files (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references users(id) on delete cascade,
  kind text not null check (kind in ('avatar','resume','certificate','lesson','material')),
  bucket text not null, path text not null unique,
  filename text not null, content_type text not null, size_bytes int not null,
  class_request_id uuid references class_requests(id) on delete cascade,
  consent_share boolean not null default false,        -- certificates: educator consents to institutions viewing
  review_status text check (review_status in ('pending','verified','rejected')),
  uploaded boolean not null default false,
  created_at timestamptz not null default now()
);
create index on files (owner_id, kind);
alter table applications add column resume_file_id uuid references files(id) on delete set null;

-- Buckets. Size/type limits are enforced by Supabase itself, not only by our API.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
 ('avatars', 'avatars', true, 2097152, array['image/png','image/jpeg','image/webp']),
 ('private-files', 'private-files', false, 26214400,
   array['application/pdf','image/png','image/jpeg','video/mp4','video/webm'])
on conflict (id) do nothing;

-- IMPORTANT: Supabase exposes public-schema tables through its REST API using the public "anon" key.
-- Turning on RLS with no policies blocks that route completely (our backend connects as the
-- database owner, which is not affected). Without this, anyone could read the users table.
alter table users enable row level security;
alter table educator_profiles enable row level security;
alter table institution_profiles enable row level security;
alter table jobs enable row level security;
alter table applications enable row level security;
alter table class_requests enable row level security;
alter table feedback enable row level security;
alter table files enable row level security;
