-- SignTeach Independent Online School Schema (PostgreSQL / Supabase)
create extension if not exists pgcrypto;

create type user_role as enum ('educator','student','institution','parent');
create type teach_mode as enum ('online','offline','both');
create type verify_status as enum ('unverified','pending','verified','rejected');
create type app_status as enum ('applied','under_review','shortlisted','interview_scheduled','selected','accepted','rejected');
create type request_status as enum ('pending','accepted','rejected','completed','cancelled');

create table users (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  email text not null unique,
  password_hash text not null,
  role user_role not null,
  location text,
  phone text,
  avatar_url text,
  is_demo boolean not null default false,
  must_change_password boolean not null default false,
  account_active boolean not null default true,
  password_changed_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table student_profiles (
  user_id uuid primary key references users(id) on delete cascade,
  application_id text unique,
  dob date,
  age int check (age between 5 and 120),
  parent_consent boolean not null default false,
  parent_name text,
  parent_contact text,
  address text,
  previous_school text,
  previous_education text,
  applying_grade int check (applying_grade between 1 and 10),
  section text not null default 'A',
  preferred_sign_language text,
  accessibility_prefs text,
  learning_interests text[] not null default '{}',
  admission_status text not null default 'pending_allocation' check (
    admission_status in ('draft','pending_allocation','submitted','under_review','documents_required','approved','rejected','payment_pending','payment_verified','enrolled')
  ),
  admission_notes text,
  notification_prefs jsonb not null default '{"email": true, "in_app": true}'
);

create table educator_profiles (
  user_id uuid primary key references users(id) on delete cascade,
  dob date,
  headline text,
  bio text,
  qualifications jsonb not null default '[]',
  experience_years int not null default 0,
  subjects text[] not null default '{}',
  sign_language text,
  isl_level text,
  spoken_languages text[] not null default '{}',
  previous_experience text,
  intro_video_url text,
  teaching_mode teach_mode not null default 'online',
  availability jsonb not null default '[]',
  time_slots text,
  hourly_fee int check (hourly_fee >= 0),
  currency text not null default 'INR',
  live_class_url text,
  school_approved boolean not null default false,
  recruitment_status text not null default 'submitted' check (
    recruitment_status in ('submitted','under_review','interview_scheduled','selected','rejected','appointed','active','inactive')
  ),
  recruitment_notes text,
  onchain_tx_hash text,
  is_demo boolean not null default false,
  verification verify_status not null default 'unverified'
);

create table password_resets (
  token_hash text primary key,
  user_id uuid not null references users(id) on delete cascade,
  expires_at timestamptz not null
);

create table courses (
  id uuid primary key default gen_random_uuid(),
  grade int not null check (grade between 1 and 10),
  section text not null default 'A',
  subject text not null,
  title text not null,
  description text not null,
  teacher_id uuid references users(id) on delete set null,
  academic_year text not null default '2026-2027',
  is_published boolean not null default true,
  is_demo boolean not null default false,
  created_at timestamptz not null default now()
);

create table school_sections (
  id uuid primary key default gen_random_uuid(),
  grade int not null check (grade between 1 and 10),
  section text not null check (section in ('A','B')),
  max_capacity int not null default 15 check (max_capacity > 0),
  teacher_id uuid references users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (grade, section)
);

create table timetable_slots (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references courses(id) on delete cascade,
  day_of_week text not null check (day_of_week in ('Mon','Tue','Wed','Thu','Fri','Sat')),
  start_time text not null,
  end_time text not null,
  room_label text not null default 'Live ISL Room'
);

create table lessons (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references courses(id) on delete cascade,
  chapter text not null default 'Chapter 1',
  title text not null,
  description text,
  order_index int not null default 1,
  video_url text not null,
  captions_vtt text not null,
  notes_url text,
  slides_url text,
  image_url text,
  visual_summary text not null,
  status text not null default 'published' check (status in ('draft','published')),
  created_at timestamptz not null default now()
);

create table quizzes (
  id uuid primary key default gen_random_uuid(),
  lesson_id uuid not null references lessons(id) on delete cascade,
  question text not null,
  visual_cue text,
  options jsonb not null,
  correct_index int not null
);

create table student_progress (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references users(id) on delete cascade,
  lesson_id uuid not null references lessons(id) on delete cascade,
  video_completed boolean not null default false,
  quiz_score int,
  quiz_passed boolean not null default false,
  teacher_feedback text,
  reviewed boolean not null default false,
  updated_at timestamptz not null default now(),
  unique (student_id, lesson_id)
);

create table assignments (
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

create table assignment_submissions (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references assignments(id) on delete cascade,
  student_id uuid not null references users(id) on delete cascade,
  answer_text text,
  file_url text,
  status text not null default 'submitted' check (status in ('submitted','evaluated')),
  marks int,
  feedback text,
  submitted_at timestamptz not null default now(),
  evaluated_at timestamptz,
  unique (assignment_id, student_id)
);

create table exams (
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

create table exam_questions (
  id uuid primary key default gen_random_uuid(),
  exam_id uuid not null references exams(id) on delete cascade,
  q_type text not null default 'mcq' check (q_type in ('mcq','text','image')),
  prompt text not null,
  image_url text,
  options jsonb not null default '[]',
  correct_index int,
  max_marks int not null default 5
);

create table exam_submissions (
  id uuid primary key default gen_random_uuid(),
  exam_id uuid not null references exams(id) on delete cascade,
  student_id uuid not null references users(id) on delete cascade,
  answers jsonb not null default '[]',
  total_marks int,
  max_marks int not null default 0,
  status text not null default 'submitted' check (status in ('submitted','evaluated')),
  teacher_remarks text,
  submitted_at timestamptz not null default now(),
  evaluated_at timestamptz,
  unique (exam_id, student_id)
);

create table attendance (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references courses(id) on delete cascade,
  student_id uuid not null references users(id) on delete cascade,
  session_date date not null,
  status text not null check (status in ('present','absent','late')),
  marked_by uuid references users(id) on delete set null,
  unique (course_id, student_id, session_date)
);

create table announcements (
  id uuid primary key default gen_random_uuid(),
  course_id uuid references courses(id) on delete cascade,
  author_id uuid references users(id) on delete set null,
  title text not null,
  body text not null,
  target_role text not null default 'all',
  created_at timestamptz not null default now()
);

create table school_messages (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references users(id) on delete cascade,
  recipient_id uuid references users(id) on delete cascade,
  course_id uuid references courses(id) on delete cascade,
  body text not null,
  created_at timestamptz not null default now()
);

create table student_remarks (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references users(id) on delete cascade,
  course_id uuid not null references courses(id) on delete cascade,
  teacher_id uuid references users(id) on delete set null,
  remark text not null,
  created_at timestamptz not null default now()
);

create table certificates (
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

create table scholarships (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null unique references users(id) on delete cascade,
  course_id uuid not null references courses(id) on delete cascade,
  amount_eth text not null default '0.1',
  recipient_wallet text not null,
  status text not null default 'released',
  tx_hash text,
  released_at timestamptz not null default now()
);

create table class_requests (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references users(id) on delete cascade,
  educator_id uuid not null references users(id) on delete cascade,
  subject text, message text, scheduled_at timestamptz,
  status request_status not null default 'pending',
  created_at timestamptz not null default now()
);

create table feedback (
  id uuid primary key default gen_random_uuid(),
  class_request_id uuid not null unique references class_requests(id) on delete cascade,
  rating int not null check (rating between 1 and 5),
  comment text, created_at timestamptz not null default now()
);

create table files (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references users(id) on delete cascade,
  kind text not null check (kind in ('avatar','resume','certificate','lesson','material','intro_video','admission_doc','assignment','submission')),
  bucket text not null, path text not null unique,
  filename text not null, content_type text not null, size_bytes int not null,
  class_request_id uuid references class_requests(id) on delete cascade,
  consent_share boolean not null default false,
  review_status text check (review_status in ('pending','verified','rejected')),
  uploaded boolean not null default false,
  created_at timestamptz not null default now()
);

create table parent_profiles (
  user_id uuid primary key references users(id) on delete cascade,
  relationship text not null default 'Parent / Guardian',
  address text,
  created_at timestamptz not null default now()
);

create table admission_applications (
  id uuid primary key default gen_random_uuid(),
  application_id text not null unique,
  tracking_code text not null,
  submitted_by_role text not null check (submitted_by_role in ('student','parent')),
  parent_user_id uuid references users(id) on delete set null,
  student_user_id uuid references users(id) on delete set null,
  student_name text not null,
  student_email text,
  student_phone text,
  dob date,
  age int check (age between 5 and 120),
  guardian_name text,
  guardian_phone text,
  guardian_email text,
  relationship text,
  address text,
  location text,
  previous_school text,
  previous_education text,
  applying_grade int not null default 8 check (applying_grade between 1 and 10),
  assigned_section text not null default 'A',
  preferred_sign_language text not null default 'Indian Sign Language (ISL)',
  accessibility_prefs text,
  supporting_doc_ids uuid[] not null default '{}',
  status text not null default 'submitted' check (
    status in ('draft','submitted','under_review','documents_required','approved','rejected','payment_pending','payment_verified','enrolled')
  ),
  admin_notes text,
  fee_amount int not null default 12000,
  concession_amount int not null default 0,
  scholarship_waiver boolean not null default false,
  fee_policy_note text,
  payable_amount int not null default 12000,
  payment_status text not null default 'not_applicable' check (
    payment_status in ('not_applicable','pending','verified','waived','failed')
  ),
  generated_login_email text,
  credential_delivery_note text,
  credentials_activated boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table fee_invoices (
  id uuid primary key default gen_random_uuid(),
  invoice_number text not null unique,
  application_ref uuid not null references admission_applications(id) on delete cascade,
  base_fee int not null,
  concession_amount int not null default 0,
  net_amount int not null,
  currency text not null default 'INR',
  waived boolean not null default false,
  status text not null default 'pending' check (status in ('pending','paid_verified','waived','cancelled')),
  gateway_order_id text,
  gateway_payment_id text,
  gateway_signature text,
  verified_by text,
  receipt_number text unique,
  paid_at timestamptz,
  created_at timestamptz not null default now()
);

create table educator_applications (
  id uuid primary key default gen_random_uuid(),
  educator_code text unique,
  educator_user_id uuid references users(id) on delete set null,
  full_name text not null,
  email text not null unique,
  phone text,
  dob date,
  location text,
  qualifications jsonb not null default '[]',
  experience_years int not null default 0,
  subjects text[] not null default '{}',
  sign_language text not null default 'Indian Sign Language (ISL)',
  isl_level text,
  spoken_languages text[] not null default '{}',
  previous_experience text,
  certificate_file_ids uuid[] not null default '{}',
  resume_file_id uuid,
  intro_video_url text,
  status text not null default 'submitted' check (
    status in ('submitted','under_review','interview_scheduled','selected','rejected','appointed','active','inactive')
  ),
  qualifications_verified boolean not null default false,
  interview_at timestamptz,
  interview_notes text,
  admin_notes text,
  activation_token_hash text,
  activation_expires_at timestamptz,
  activated_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table contact_inquiries (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  email text not null,
  role_interest text,
  subject text not null,
  message text not null,
  created_at timestamptz not null default now()
);
