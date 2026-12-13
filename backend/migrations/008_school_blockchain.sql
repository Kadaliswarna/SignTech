-- Run after 007_auth_profiles.sql in the Supabase SQL editor.
-- Adds parent consent fields, Class 8-10 Maths & Science ISL courses, lessons, visual quizzes,
-- student progress, certificate wallet, scholarship escrow tracking, and sample placeholder courses.

alter table student_profiles
  add column if not exists age int check (age between 5 and 120),
  add column if not exists parent_consent boolean not null default false,
  add column if not exists parent_name text,
  add column if not exists parent_contact text;

alter table educator_profiles
  add column if not exists live_class_url text,
  add column if not exists school_approved boolean not null default false,
  add column if not exists onchain_tx_hash text;

create table if not exists courses (
  id uuid primary key default gen_random_uuid(),
  grade int not null check (grade in (8, 9, 10)),
  subject text not null check (subject in ('Maths', 'Science')),
  title text not null,
  description text not null,
  teacher_id uuid references users(id) on delete set null,
  is_published boolean not null default true,
  is_demo boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists lessons (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references courses(id) on delete cascade,
  title text not null,
  order_index int not null default 1,
  video_url text not null,
  captions_vtt text not null,
  visual_summary text not null,
  created_at timestamptz not null default now()
);

create table if not exists quizzes (
  id uuid primary key default gen_random_uuid(),
  lesson_id uuid not null references lessons(id) on delete cascade,
  question text not null,
  visual_cue text,
  options jsonb not null,
  correct_index int not null
);

create table if not exists student_progress (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references users(id) on delete cascade,
  lesson_id uuid not null references lessons(id) on delete cascade,
  video_completed boolean not null default false,
  quiz_score int,
  quiz_passed boolean not null default false,
  updated_at timestamptz not null default now(),
  unique (student_id, lesson_id)
);

create table if not exists certificates (
  id uuid primary key default gen_random_uuid(),
  cert_code text not null unique,
  cert_hash text not null unique,
  student_id uuid not null references users(id) on delete cascade,
  course_id uuid not null references courses(id) on delete cascade,
  issued_by uuid references users(id) on delete set null,
  status text not null default 'active' check (status in ('active', 'revoked')),
  issue_tx_hash text,
  revoke_tx_hash text,
  issued_at timestamptz not null default now(),
  unique (student_id, course_id)
);

create table if not exists scholarships (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null unique references users(id) on delete cascade,
  course_id uuid not null references courses(id) on delete cascade,
  amount_eth text not null default '0.1',
  recipient_wallet text not null,
  status text not null default 'released',
  tx_hash text,
  released_at timestamptz not null default now()
);

alter table courses enable row level security;
alter table lessons enable row level security;
alter table quizzes enable row level security;
alter table student_progress enable row level security;
alter table certificates enable row level security;
alter table scholarships enable row level security;

-- Seed Class 8-10 Maths & Science demo courses taught in ISL
insert into courses (id, grade, subject, title, description, teacher_id, is_published, is_demo)
values
  ('00000000-0000-4000-b000-000000000001'::uuid, 8, 'Maths', 'Class 8 Maths: Linear Equations in ISL',
   'Step-by-step visual algebra and balancing equations taught in Indian Sign Language with captions.',
   '00000000-0000-4000-8000-000000000099'::uuid, true, true),
  ('00000000-0000-4000-b000-000000000002'::uuid, 9, 'Science', 'Class 9 Science: Motion, Force & Laws in ISL',
   'Visual motion graphs, inertia demonstrations, and Newtons laws in Indian Sign Language.',
   '00000000-0000-4000-8000-000000000099'::uuid, true, true),
  ('00000000-0000-4000-b000-000000000003'::uuid, 10, 'Maths', 'Class 10 Maths: Quadratic Equations & Triangles',
   'Visual factoring, roots, and geometry proofs in ISL with high-contrast diagrams.',
   '00000000-0000-4000-8000-000000000099'::uuid, true, true)
on conflict (id) do nothing;

insert into lessons (id, course_id, title, order_index, video_url, captions_vtt, visual_summary)
values
  ('00000000-0000-4000-c000-000000000001'::uuid,
   '00000000-0000-4000-b000-000000000001'::uuid,
   'Balancing One-Variable Equations',
   1,
   '/sample-videos/isl-math.webm',
   '/sample-videos/isl-math.vtt',
   'Think of an equation like a balance scale: whatever you add or subtract on the left side, do the exact same on the right side to isolate x.'),
  ('00000000-0000-4000-c000-000000000002'::uuid,
   '00000000-0000-4000-b000-000000000002'::uuid,
   'Understanding Speed, Velocity & Acceleration',
   1,
   '/sample-videos/isl-science.webm',
   '/sample-videos/isl-science.vtt',
   'Speed is distance divided by time. Velocity includes direction. Acceleration measures how fast velocity changes over time.'),
  ('00000000-0000-4000-c000-000000000003'::uuid,
   '00000000-0000-4000-b000-000000000003'::uuid,
   'Solving x² + 5x + 6 = 0 Visually',
   1,
   '/sample-videos/isl-math.webm',
   '/sample-videos/isl-math.vtt',
   'Split the middle term into two numbers that multiply to 6 and add to 5: (x + 2)(x + 3) = 0, giving roots x = -2 and x = -3.')
on conflict (id) do nothing;

insert into quizzes (id, lesson_id, question, visual_cue, options, correct_index)
values
  ('00000000-0000-4000-d000-000000000001'::uuid,
   '00000000-0000-4000-c000-000000000001'::uuid,
   'If 2x + 4 = 12, what is the value of x?',
   'Balance scale visual: [ 2x + 4 ] = [ 12 ] -> subtract 4 from both sides -> [ 2x ] = [ 8 ]',
   '["x = 2", "x = 4", "x = 6", "x = 8"]'::jsonb,
   1),
  ('00000000-0000-4000-d000-000000000002'::uuid,
   '00000000-0000-4000-c000-000000000002'::uuid,
   'A bicycle covers 60 meters in 10 seconds in a straight line. What is its speed?',
   'Distance bar: 60 m | Time clock: 10 s | Formula: Speed = Distance / Time',
   '["4 m/s", "6 m/s", "10 m/s", "600 m/s"]'::jsonb,
   1),
  ('00000000-0000-4000-d000-000000000003'::uuid,
   '00000000-0000-4000-c000-000000000003'::uuid,
   'What are the roots of x² + 5x + 6 = 0?',
   'Factor rectangles: (x + 2) * (x + 3) = 0',
   '["x = 2, 3", "x = -2, -3", "x = -1, -6", "x = 1, 6"]'::jsonb,
   1)
on conflict (id) do nothing;
