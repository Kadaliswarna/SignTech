-- Run after 006_demo_jobs.sql in the Supabase SQL editor.
-- Adds student_profiles, institution contact_details, demo user flag, password_resets (if not run via 003),
-- and 3 clearly labelled judge demo accounts (one per role).

alter table users
  add column if not exists is_demo boolean not null default false,
  add column if not exists password_changed_at timestamptz not null default now();

create table if not exists student_profiles (
  user_id uuid primary key references users(id) on delete cascade,
  learning_interests text[] not null default '{}',
  preferred_sign_language text
);
alter table student_profiles enable row level security;

alter table institution_profiles
  add column if not exists contact_details text;

create table if not exists password_resets (
  token_hash text primary key,
  user_id uuid not null references users(id) on delete cascade,
  expires_at timestamptz not null
);
alter table password_resets enable row level security;

-- Demo Educator account (password: DemoEducator123!)
insert into users (id, full_name, email, password_hash, role, location, avatar_url, is_demo)
values (
  '00000000-0000-4000-8000-000000000099'::uuid,
  'Demo Educator (Asha Rao)',
  'educator.demo@signteach.example',
  crypt('DemoEducator123!', gen_salt('bf')),
  'educator'::user_role,
  'Bengaluru, Karnataka',
  '/avatars/edu-1.jpg',
  true
)
on conflict (email) do update
  set is_demo = true;

insert into educator_profiles (
  user_id, headline, bio, qualifications, experience_years, subjects, sign_language,
  spoken_languages, teaching_mode, availability, time_slots, hourly_fee, currency, is_demo, verification
)
values (
  '00000000-0000-4000-8000-000000000099'::uuid,
  'Demo Educator — Mathematics & ISL',
  'Sample educator account for hackathon evaluation.',
  '["M.Sc. Mathematics", "B.Ed (Special Education)"]'::jsonb,
  6,
  array['Mathematics', 'Science'],
  'ISL, ASL',
  array['English', 'Hindi'],
  'both'::teach_mode,
  '["Mon", "Wed", "Fri"]'::jsonb,
  '10:00 AM – 1:00 PM',
  750,
  'INR',
  true,
  'unverified'::verify_status
)
on conflict (user_id) do nothing;

-- Demo Student account (password: DemoStudent123!)
insert into users (id, full_name, email, password_hash, role, location, is_demo)
values (
  '00000000-0000-4000-8000-000000000098'::uuid,
  'Demo Student (Kabir Verma)',
  'student.demo@signteach.example',
  crypt('DemoStudent123!', gen_salt('bf')),
  'student'::user_role,
  'Pune, Maharashtra',
  true
)
on conflict (email) do update
  set is_demo = true;

insert into student_profiles (user_id, learning_interests, preferred_sign_language)
values (
  '00000000-0000-4000-8000-000000000098'::uuid,
  array['Mathematics', 'Python', 'English Communication'],
  'ISL'
)
on conflict (user_id) do nothing;

-- Demo Institution account (password: DemoInstitution123!)
insert into users (id, full_name, email, password_hash, role, location, is_demo)
values (
  '00000000-0000-4000-8000-000000000097'::uuid,
  'Demo Institution (Navjyoti Academy)',
  'institution.demo@signteach.example',
  crypt('DemoInstitution123!', gen_salt('bf')),
  'institution'::user_role,
  'Bengaluru, Karnataka',
  true
)
on conflict (email) do update
  set is_demo = true;

insert into institution_profiles (user_id, org_name, org_type, description, website, contact_details, logo_url)
values (
  '00000000-0000-4000-8000-000000000097'::uuid,
  'Demo Institution (Navjyoti Academy)',
  'Inclusive School',
  'Sample institution account for hackathon evaluation.',
  'https://navjyoti.example',
  '+91-80-5555-0101 · hiring@navjyoti.example',
  '/logos/inst-1.svg'
)
on conflict (user_id) do nothing;
