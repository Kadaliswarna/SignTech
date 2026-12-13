-- Stage 10: 10 Classes x 2 Sections (A/B) = 20 Sections, Capacity 15/section (300 total), 10 Distinct Approved Teachers

alter table student_profiles
  drop constraint if exists student_profiles_admission_status_check;

alter table student_profiles
  add constraint student_profiles_admission_status_check check (
    admission_status in (
      'draft','pending_allocation','submitted','under_review','documents_required',
      'approved','rejected','payment_pending','payment_verified','enrolled'
    )
  );

create table if not exists school_sections (
  id uuid primary key default gen_random_uuid(),
  grade int not null check (grade between 1 and 10),
  section text not null check (section in ('A','B')),
  max_capacity int not null default 15 check (max_capacity > 0),
  teacher_id uuid references users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (grade, section)
);

-- Seed 9 additional approved Deaf educators (alongside educator.demo@signteach.example = Class 8) = 10 approved teachers
insert into users (id, full_name, email, password_hash, role, location, phone, is_demo)
values
  ('00000000-0000-4000-8000-000000000201'::uuid, 'Arjun Nair', 'teacher1.demo@signteach.example', crypt('DemoEducator123!', gen_salt('bf')), 'educator'::user_role, 'Kochi, Kerala', '+91-98000-10001', true),
  ('00000000-0000-4000-8000-000000000202'::uuid, 'Kavita Rao', 'teacher2.demo@signteach.example', crypt('DemoEducator123!', gen_salt('bf')), 'educator'::user_role, 'Bengaluru, Karnataka', '+91-98000-10002', true),
  ('00000000-0000-4000-8000-000000000203'::uuid, 'Suresh Menon', 'teacher3.demo@signteach.example', crypt('DemoEducator123!', gen_salt('bf')), 'educator'::user_role, 'Chennai, Tamil Nadu', '+91-98000-10003', true),
  ('00000000-0000-4000-8000-000000000204'::uuid, 'Priya Sharma', 'teacher4.demo@signteach.example', crypt('DemoEducator123!', gen_salt('bf')), 'educator'::user_role, 'Jaipur, Rajasthan', '+91-98000-10004', true),
  ('00000000-0000-4000-8000-000000000205'::uuid, 'Vikram Joshi', 'teacher5.demo@signteach.example', crypt('DemoEducator123!', gen_salt('bf')), 'educator'::user_role, 'Pune, Maharashtra', '+91-98000-10005', true),
  ('00000000-0000-4000-8000-000000000206'::uuid, 'Neha Kulkarni', 'teacher6.demo@signteach.example', crypt('DemoEducator123!', gen_salt('bf')), 'educator'::user_role, 'Nagpur, Maharashtra', '+91-98000-10006', true),
  ('00000000-0000-4000-8000-000000000207'::uuid, 'Ramesh Iyer', 'teacher7.demo@signteach.example', crypt('DemoEducator123!', gen_salt('bf')), 'educator'::user_role, 'Hyderabad, Telangana', '+91-98000-10007', true),
  ('00000000-0000-4000-8000-000000000209'::uuid, 'Deepak Verma', 'teacher9.demo@signteach.example', crypt('DemoEducator123!', gen_salt('bf')), 'educator'::user_role, 'Lucknow, Uttar Pradesh', '+91-98000-10009', true),
  ('00000000-0000-4000-8000-000000000210'::uuid, 'Sunita Patel', 'teacher10.demo@signteach.example', crypt('DemoEducator123!', gen_salt('bf')), 'educator'::user_role, 'Ahmedabad, Gujarat', '+91-98000-10010', true)
on conflict (email) do nothing;

insert into educator_profiles (
  user_id, headline, bio, qualifications, experience_years, subjects, sign_language, isl_level,
  spoken_languages, school_approved, recruitment_status, verification, is_demo
)
select
  u.id,
  'Appointed Deaf ISL Educator',
  'Qualified SignTeach school educator specializing in visual & Indian Sign Language instruction.',
  '["B.Ed Special Education (HI)", "Diploma in ISL Teaching"]'::jsonb,
  5,
  array['Mathematics','Science','Indian Sign Language'],
  'Indian Sign Language (ISL)',
  'Native / Fluent',
  array['ISL','English','Hindi'],
  true,
  'active',
  'verified'::verify_status,
  true
from users u
where u.email in (
  'teacher1.demo@signteach.example','teacher2.demo@signteach.example','teacher3.demo@signteach.example',
  'teacher4.demo@signteach.example','teacher5.demo@signteach.example','teacher6.demo@signteach.example',
  'teacher7.demo@signteach.example','teacher9.demo@signteach.example','teacher10.demo@signteach.example'
)
on conflict (user_id) do update
  set school_approved = true,
      recruitment_status = 'active',
      verification = 'verified'::verify_status;

-- Create all 20 sections (Class 1..10 x Section A/B), each assigned to its dedicated teacher (2 sections per teacher initially)
insert into school_sections (grade, section, max_capacity, teacher_id)
select
  g,
  sec,
  15,
  (select id from users where email = case g
    when 1 then 'teacher1.demo@signteach.example'
    when 2 then 'teacher2.demo@signteach.example'
    when 3 then 'teacher3.demo@signteach.example'
    when 4 then 'teacher4.demo@signteach.example'
    when 5 then 'teacher5.demo@signteach.example'
    when 6 then 'teacher6.demo@signteach.example'
    when 7 then 'teacher7.demo@signteach.example'
    when 8 then 'educator.demo@signteach.example'
    when 9 then 'teacher9.demo@signteach.example'
    when 10 then 'teacher10.demo@signteach.example'
  end limit 1)
from generate_series(1, 10) as g
cross join (values ('A'), ('B')) as s(sec)
on conflict (grade, section) do nothing;

-- Ensure Section B also has Maths & Science courses for every class 1..10 so both sections work independently
insert into courses (grade, section, subject, title, description, teacher_id, is_published, is_demo)
select
  ss.grade,
  'B',
  sub.subject,
  'Class ' || ss.grade || ' ' || sub.subject || ' (Section B · ISL)',
  'Structured ' || sub.subject || ' curriculum for Class ' || ss.grade || ' Section B taught in Indian Sign Language.',
  ss.teacher_id,
  true,
  true
from school_sections ss
cross join (values ('Maths'), ('Science')) as sub(subject)
where ss.section = 'B'
  and not exists (
    select 1 from courses c where c.grade = ss.grade and c.section = 'B' and c.subject = sub.subject
  );

-- Align existing courses so every course uses its section's allocated teacher (no single teacher owning all 10 classes!)
update courses c
set teacher_id = ss.teacher_id
from school_sections ss
where ss.grade = c.grade and ss.section = coalesce(nullif(c.section, ''), 'A');
