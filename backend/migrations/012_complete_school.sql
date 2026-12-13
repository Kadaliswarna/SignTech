-- Run after 011_job_filters_statuses.sql to add full online school tables
-- (admissions, educator recruitment, timetable, assignments, exams, attendance, announcements, messages, remarks).

alter table student_profiles
  add column if not exists application_id text,
  add column if not exists dob date,
  add column if not exists address text,
  add column if not exists previous_school text,
  add column if not exists previous_education text,
  add column if not exists applying_grade int check (applying_grade between 1 and 10),
  add column if not exists section text not null default 'A',
  add column if not exists accessibility_prefs text,
  add column if not exists admission_status text not null default 'draft',
  add column if not exists admission_notes text,
  add column if not exists notification_prefs jsonb not null default '{"email": true, "in_app": true}';

alter table educator_profiles
  add column if not exists dob date,
  add column if not exists recruitment_status text not null default 'submitted',
  add column if not exists recruitment_notes text;

alter table courses drop constraint if exists courses_subject_check;
alter table courses
  add column if not exists section text not null default 'A',
  add column if not exists academic_year text not null default '2026-2027';

alter table lessons
  add column if not exists chapter text not null default 'Chapter 1',
  add column if not exists description text,
  add column if not exists notes_url text,
  add column if not exists slides_url text,
  add column if not exists image_url text,
  add column if not exists status text not null default 'published';

alter table files drop constraint if exists files_kind_check;
alter table files add constraint files_kind_check
  check (kind in ('avatar','resume','certificate','lesson','material','intro_video','admission_doc','assignment','submission'));

create table if not exists timetable_slots (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references courses(id) on delete cascade,
  day_of_week text not null check (day_of_week in ('Mon','Tue','Wed','Thu','Fri','Sat')),
  start_time text not null,
  end_time text not null,
  room_label text not null default 'Live ISL Room'
);

create table if not exists assignments (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references courses(id) on delete cascade,
  teacher_id uuid references users(id) on delete set null,
  title text not null,
  instructions text not null,
  attachment_url text,
  deadline timestamptz,
  max_marks int not null default 100,
  created_at timestamptz not null default now()
);

create table if not exists assignment_submissions (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references assignments(id) on delete cascade,
  student_id uuid not null references users(id) on delete cascade,
  answer_text text,
  file_url text,
  status text not null default 'submitted',
  marks int,
  feedback text,
  submitted_at timestamptz not null default now(),
  evaluated_at timestamptz,
  unique (assignment_id, student_id)
);

create table if not exists exams (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references courses(id) on delete cascade,
  teacher_id uuid references users(id) on delete set null,
  title text not null,
  instructions text,
  duration_minutes int not null default 30,
  scheduled_at timestamptz,
  results_published boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists exam_questions (
  id uuid primary key default gen_random_uuid(),
  exam_id uuid not null references exams(id) on delete cascade,
  q_type text not null default 'mcq',
  prompt text not null,
  image_url text,
  options jsonb not null default '[]',
  correct_index int,
  max_marks int not null default 5
);

create table if not exists exam_submissions (
  id uuid primary key default gen_random_uuid(),
  exam_id uuid not null references exams(id) on delete cascade,
  student_id uuid not null references users(id) on delete cascade,
  answers jsonb not null default '[]',
  total_marks int,
  max_marks int not null default 0,
  status text not null default 'submitted',
  teacher_remarks text,
  submitted_at timestamptz not null default now(),
  evaluated_at timestamptz,
  unique (exam_id, student_id)
);

create table if not exists attendance (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references courses(id) on delete cascade,
  student_id uuid not null references users(id) on delete cascade,
  session_date date not null,
  status text not null check (status in ('present','absent','late')),
  marked_by uuid references users(id) on delete set null,
  unique (course_id, student_id, session_date)
);

create table if not exists announcements (
  id uuid primary key default gen_random_uuid(),
  course_id uuid references courses(id) on delete cascade,
  author_id uuid references users(id) on delete set null,
  title text not null,
  body text not null,
  target_role text not null default 'all',
  created_at timestamptz not null default now()
);

create table if not exists school_messages (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references users(id) on delete cascade,
  recipient_id uuid references users(id) on delete cascade,
  course_id uuid references courses(id) on delete cascade,
  body text not null,
  created_at timestamptz not null default now()
);

create table if not exists student_remarks (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references users(id) on delete cascade,
  course_id uuid not null references courses(id) on delete cascade,
  teacher_id uuid references users(id) on delete set null,
  remark text not null,
  created_at timestamptz not null default now()
);

-- Configure Demo Student (Enrolled in Class 8, Section A) & Demo Educator (Appointed & Active)
update users set phone = coalesce(phone, '+91-98200-54321')
where id = '00000000-0000-4000-8000-000000000098'::uuid;

update student_profiles
set application_id = coalesce(application_id, 'ADM-2026-0098'),
    dob = coalesce(dob, date '2012-06-15'),
    age = coalesce(age, 14),
    parent_consent = true,
    parent_name = coalesce(parent_name, 'Sunita Verma'),
    parent_contact = coalesce(parent_contact, '+91-98200-11111'),
    address = coalesce(address, '14 MG Road, Pune, Maharashtra'),
    previous_school = coalesce(previous_school, 'Pragati Inclusive Primary School'),
    previous_education = coalesce(previous_education, 'Completed Class 7'),
    applying_grade = 8,
    section = 'A',
    accessibility_prefs = coalesce(accessibility_prefs, 'High contrast, visual captions on all lessons'),
    admission_status = 'enrolled'
where user_id = '00000000-0000-4000-8000-000000000098'::uuid;

update educator_profiles
set dob = coalesce(dob, date '1991-04-10'),
    recruitment_status = 'active',
    school_approved = true
where user_id = '00000000-0000-4000-8000-000000000099'::uuid;

-- Seed Class 8 Science & English courses too so Class 8 Student has a rich multi-subject schedule
insert into courses (id, grade, section, subject, title, description, teacher_id, is_published, is_demo)
values
  ('00000000-0000-4000-b000-000000000004'::uuid, 8, 'A', 'Science', 'Class 8 Science: Force, Pressure & Sound (Visual)',
   'Explore force, friction, and visual wave patterns in Indian Sign Language.',
   '00000000-0000-4000-8000-000000000099'::uuid, true, true),
  ('00000000-0000-4000-b000-000000000005'::uuid, 8, 'A', 'English', 'Class 8 English: Bilingual ISL-to-English Reading',
   'Build grammar, comprehension, and written essay skills bridged from Indian Sign Language.',
   '00000000-0000-4000-8000-000000000099'::uuid, true, true)
on conflict (id) do nothing;

insert into lessons (id, course_id, chapter, title, description, order_index, video_url, captions_vtt, visual_summary, status)
values
  ('00000000-0000-4000-c000-000000000004'::uuid,
   '00000000-0000-4000-b000-000000000004'::uuid,
   'Chapter 1: Force & Pressure',
   'Push, Pull & Surface Area in ISL',
   'Visual examples of balanced and unbalanced forces with clear ISL signing.',
   1, '/sample-videos/isl-science.webm', '/sample-videos/isl-science.vtt',
   'Pressure equals Force divided by Area. Smaller contact area produces higher pressure.', 'published'),
  ('00000000-0000-4000-c000-000000000005'::uuid,
   '00000000-0000-4000-b000-000000000005'::uuid,
   'Chapter 1: Sentence Structure',
   'Subject, Verb & Object Visual Mapping',
   'Comparing ISL topic-comment order with English SVO sentence structure.',
   1, '/sample-videos/isl-math.webm', '/sample-videos/isl-primary.vtt',
   'Identify who does the action (Subject), the action (Verb), and who receives it (Object).', 'published')
on conflict (id) do nothing;

-- Seed Timetable for Class 8 Section A
insert into timetable_slots (id, course_id, day_of_week, start_time, end_time, room_label)
values
  ('00000000-0000-4000-f100-000000000001'::uuid, '00000000-0000-4000-b000-000000000001'::uuid, 'Mon', '09:30 AM', '10:30 AM', 'ISL Room 8A-Maths'),
  ('00000000-0000-4000-f100-000000000002'::uuid, '00000000-0000-4000-b000-000000000004'::uuid, 'Tue', '11:00 AM', '12:00 PM', 'ISL Room 8A-Science'),
  ('00000000-0000-4000-f100-000000000003'::uuid, '00000000-0000-4000-b000-000000000005'::uuid, 'Wed', '09:30 AM', '10:30 AM', 'ISL Room 8A-English'),
  ('00000000-0000-4000-f100-000000000004'::uuid, '00000000-0000-4000-b000-000000000001'::uuid, 'Thu', '09:30 AM', '10:30 AM', 'ISL Room 8A-Maths'),
  ('00000000-0000-4000-f100-000000000005'::uuid, '00000000-0000-4000-b000-000000000004'::uuid, 'Fri', '11:00 AM', '12:00 PM', 'ISL Room 8A-Science')
on conflict (id) do nothing;

-- Seed Assignment & Exam for Class 8 Maths
insert into assignments (id, course_id, teacher_id, title, instructions, deadline, max_marks)
values
  ('00000000-0000-4000-f200-000000000001'::uuid,
   '00000000-0000-4000-b000-000000000001'::uuid,
   '00000000-0000-4000-8000-000000000099'::uuid,
   'Linear Equations Practice Worksheet',
   'Solve 3x - 5 = 16 and 4(x + 2) = 24. Type your steps clearly or upload a photo/PDF of your notebook.',
   now() + interval '5 days',
   20)
on conflict (id) do nothing;

insert into exams (id, course_id, teacher_id, title, instructions, duration_minutes, scheduled_at, results_published)
values
  ('00000000-0000-4000-f300-000000000001'::uuid,
   '00000000-0000-4000-b000-000000000001'::uuid,
   '00000000-0000-4000-8000-000000000099'::uuid,
   'Class 8 Maths Unit Test 1',
   'Answer all visual, MCQ, and short-step questions within 20 minutes. No audio needed.',
   20,
   now() + interval '1 day',
   true)
on conflict (id) do nothing;

insert into exam_questions (id, exam_id, q_type, prompt, options, correct_index, max_marks)
values
  ('00000000-0000-4000-f400-000000000001'::uuid,
   '00000000-0000-4000-f300-000000000001'::uuid,
   'mcq',
   'Solve for x: 3x + 6 = 21',
   '["x = 3", "x = 5", "x = 7", "x = 9"]'::jsonb,
   1, 5),
  ('00000000-0000-4000-f400-000000000002'::uuid,
   '00000000-0000-4000-f300-000000000001'::uuid,
   'text',
   'Explain in 1-2 lines how you keep an equation balanced when subtracting a number from the left side.',
   '[]'::jsonb,
   null, 5)
on conflict (id) do nothing;

-- Seed Attendance & Announcements
insert into attendance (id, course_id, student_id, session_date, status, marked_by)
values
  ('00000000-0000-4000-f500-000000000001'::uuid, '00000000-0000-4000-b000-000000000001'::uuid, '00000000-0000-4000-8000-000000000098'::uuid, current_date - 3, 'present', '00000000-0000-4000-8000-000000000099'::uuid),
  ('00000000-0000-4000-f500-000000000002'::uuid, '00000000-0000-4000-b000-000000000004'::uuid, '00000000-0000-4000-8000-000000000098'::uuid, current_date - 2, 'present', '00000000-0000-4000-8000-000000000099'::uuid),
  ('00000000-0000-4000-f500-000000000003'::uuid, '00000000-0000-4000-b000-000000000005'::uuid, '00000000-0000-4000-8000-000000000098'::uuid, current_date - 1, 'present', '00000000-0000-4000-8000-000000000099'::uuid)
on conflict (course_id, student_id, session_date) do nothing;

insert into announcements (id, course_id, author_id, title, body, target_role)
values
  ('00000000-0000-4000-f600-000000000001'::uuid, null, '00000000-0000-4000-8000-000000000096'::uuid,
   'Welcome to SignTeach Academic Term 2026–2027',
   'All live classes are conducted in Indian Sign Language with synchronized whiteboard and visual chat.', 'all'),
  ('00000000-0000-4000-f600-000000000002'::uuid, '00000000-0000-4000-b000-000000000001'::uuid, '00000000-0000-4000-8000-000000000099'::uuid,
   'Class 8 Maths Live Practice Reminder',
   'Please watch the Linear Equations ISL video and attempt the worksheet before Friday.', 'student')
on conflict (id) do nothing;
