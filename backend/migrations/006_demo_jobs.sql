-- Run after 005_demo_educators.sql in the Supabase SQL editor.
-- Adds extended job fields, institution logo, saved_jobs table, and seeds 8 demo vacancies.

alter table institution_profiles
  add column if not exists logo_url text;

alter table jobs
  add column if not exists experience_required text,
  add column if not exists sign_language text,
  add column if not exists teaching_mode text,
  add column if not exists required_skills text[] not null default '{}',
  add column if not exists deadline date,
  add column if not exists is_demo boolean not null default false;

create table if not exists saved_jobs (
  user_id uuid not null references users(id) on delete cascade,
  job_id uuid not null references jobs(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, job_id)
);
alter table saved_jobs enable row level security;

with demo_inst(id, org_name, email, location, org_type, description, website, logo_url) as (
  values
    ('00000000-0000-4000-9000-000000000001'::uuid, 'Navjyoti Inclusive Academy', 'navjyoti.demo@signteach.example', 'Bengaluru, Karnataka', 'Inclusive School', 'K-12 bilingual school supporting Deaf and hard-of-hearing students with ISL-first STEM instruction.', 'https://navjyoti.example', '/logos/inst-1.svg'),
    ('00000000-0000-4000-9000-000000000002'::uuid, 'Pragati Deaf High School', 'pragati.demo@signteach.example', 'Pune, Maharashtra', 'High School', 'Secondary school focused on hands-on science education and visual laboratory learning.', 'https://pragati.example', '/logos/inst-2.svg'),
    ('00000000-0000-4000-9000-000000000003'::uuid, 'SkillBridge Inclusive Tech Institute', 'skillbridge.demo@signteach.example', 'Hyderabad, Telangana', 'Tech Institute', 'Vocational and higher-ed coding academy training Deaf learners for software engineering roles.', 'https://skillbridge.example', '/logos/inst-3.svg'),
    ('00000000-0000-4000-9000-000000000004'::uuid, 'Sankalp Learning Foundation', 'sankalp.demo@signteach.example', 'Kochi, Kerala', 'NGO', 'Non-profit learning collective empowering Deaf youth with English literacy and career readiness.', 'https://sankalp.example', '/logos/inst-4.svg'),
    ('00000000-0000-4000-9000-000000000005'::uuid, 'Vidya Jyoti STEM College', 'vidyajyoti.demo@signteach.example', 'Chennai, Tamil Nadu', 'Junior College', 'Senior secondary college offering accessible life-sciences and pre-medical coaching.', 'https://vidyajyoti.example', '/logos/inst-5.svg'),
    ('00000000-0000-4000-9000-000000000006'::uuid, 'Asha Kiran Inclusive School', 'ashakiran.demo@signteach.example', 'New Delhi, Delhi', 'Special School', 'Inclusive primary and middle school led by RCI-certified special educators.', 'https://ashakiran.example', '/logos/inst-6.svg'),
    ('00000000-0000-4000-9000-000000000007'::uuid, 'CodeAccess Academy', 'codeaccess.demo@signteach.example', 'Remote (India)', 'Online Academy', 'Remote web engineering bootcamp designed around WCAG accessibility and sign-language mentoring.', 'https://codeaccess.example', '/logos/inst-7.svg'),
    ('00000000-0000-4000-9000-000000000008'::uuid, 'SignFirst Community Center', 'signfirst.demo@signteach.example', 'Mumbai, Maharashtra', 'Community Center', 'Community hub running ISL and ASL classes for families, teachers, and learners.', 'https://signfirst.example', '/logos/inst-8.svg')
),
ins_inst_users as (
  insert into users (id, full_name, email, password_hash, role, location)
  select id, org_name, email, crypt('DemoInstitution123!', gen_salt('bf')), 'institution'::user_role, location
  from demo_inst
  on conflict (email) do update
    set full_name = excluded.full_name,
        location = excluded.location
  returning id
),
ins_inst_profiles as (
  insert into institution_profiles (user_id, org_name, org_type, description, website, logo_url)
  select id, org_name, org_type, description, website, logo_url
  from demo_inst
  on conflict (user_id) do update
    set org_name = excluded.org_name,
        org_type = excluded.org_type,
        description = excluded.description,
        website = excluded.website,
        logo_url = excluded.logo_url
  returning user_id
),
demo_jobs(id, institution_id, title, description, subjects, required_qualifications, experience_required, sign_language, teaching_mode, compensation, location, employment_type, required_skills, deadline) as (
  values
    ('00000000-0000-4000-a000-000000000001'::uuid, '00000000-0000-4000-9000-000000000001'::uuid,
     'Mathematics Educator',
     'Teach secondary-level algebra, geometry, and calculus using visual problem-solving and Indian Sign Language for Deaf learners.',
     array['Mathematics', 'Algebra', 'Geometry'], 'M.Sc. Mathematics, B.Ed (Special Education)', '3+ years', 'ISL', 'Hybrid',
     '₹48,000 – ₹68,000 / month', 'Bengaluru, Karnataka', 'Full-time',
     array['Algebra & Calculus', 'Indian Sign Language', 'Visual Teaching Aids', 'Curriculum Design'], date '2027-01-31'),
    ('00000000-0000-4000-a000-000000000002'::uuid, '00000000-0000-4000-9000-000000000002'::uuid,
     'Science Teacher',
     'Lead hands-on physics and chemistry classroom sessions with visual lab guides, concept diagrams, and fluent ISL instruction.',
     array['Science', 'Physics', 'Chemistry'], 'B.Sc. / M.Sc. Science, B.Ed', '2–4 years', 'ISL', 'Offline',
     '₹42,000 – ₹58,000 / month', 'Pune, Maharashtra', 'Full-time',
     array['Lab Demonstrations', 'ISL Fluency', 'NCERT Science', 'Visual Experimentation'], date '2027-02-15'),
    ('00000000-0000-4000-a000-000000000003'::uuid, '00000000-0000-4000-9000-000000000003'::uuid,
     'Computer Science Educator',
     'Deliver live online Python, algorithms, and software fundamentals cohorts with captioned slides and bilingual ISL/ASL explanations.',
     array['Computer Science', 'Python', 'Algorithms'], 'B.Tech / M.Tech Computer Science or MCA', '2+ years', 'ISL / ASL', 'Online',
     '₹60,000 – ₹90,000 / month', 'Hyderabad, Telangana', 'Full-time',
     array['Python', 'Data Structures', 'Live Coding in Sign', 'Accessible Slides'], date '2027-02-10'),
    ('00000000-0000-4000-a000-000000000004'::uuid, '00000000-0000-4000-9000-000000000004'::uuid,
     'English Communication Teacher',
     'Coach Deaf young adults in written English, workplace communication, and bilingual reading comprehension via sign-to-text bridges.',
     array['English', 'Communication', 'Literacy'], 'M.A. English, Diploma in Deaf Education', '2+ years', 'ISL / BSL', 'Online',
     '₹28,000 – ₹38,000 / month', 'Kochi, Kerala', 'Part-time',
     array['Written English', 'Bilingual Literacy', 'Reading Comprehension', 'Sign-to-Text Bridging'], date '2027-01-25'),
    ('00000000-0000-4000-a000-000000000005'::uuid, '00000000-0000-4000-9000-000000000005'::uuid,
     'Biology Teacher',
     'Teach senior-secondary botany, zoology, and human physiology using high-contrast anatomical visuals and structured ISL terminology.',
     array['Biology', 'Science', 'Life Sciences'], 'M.Sc. Biology / Life Sciences, B.Ed', '3–6 years', 'ISL', 'Hybrid',
     '₹45,000 – ₹62,000 / month', 'Chennai, Tamil Nadu', 'Full-time',
     array['Human Anatomy', 'Visual Lab Guides', 'Exam Coaching', 'Indian Sign Language'], date '2027-02-20'),
    ('00000000-0000-4000-a000-000000000006'::uuid, '00000000-0000-4000-9000-000000000006'::uuid,
     'Special Education Teacher',
     'Design Individualized Education Plans (IEPs) and deliver multi-subject classroom support tailored for Deaf and hard-of-hearing learners.',
     array['Special Education', 'Inclusive Pedagogy'], 'B.Ed / M.Ed Special Education (HI), RCI Registered', '1–4 years', 'ISL', 'Offline',
     '₹38,000 – ₹55,000 / month', 'New Delhi, Delhi', 'Full-time',
     array['IEP Planning', 'Hearing Impairment Pedagogy', 'Parent Counseling', 'Inclusive Assessment'], date '2027-02-05'),
    ('00000000-0000-4000-a000-000000000007'::uuid, '00000000-0000-4000-9000-000000000007'::uuid,
     'Web Development Instructor',
     'Mentor learners building accessible React, HTML, and CSS web projects in remote cohort workshops with live captions and sign support.',
     array['Web Development', 'Computer Science', 'React'], 'B.E. / B.Tech or Equivalent Portfolio', '3+ years', 'ISL / ASL', 'Online',
     '₹55,000 – ₹85,000 / month', 'Remote (India)', 'Contract',
     array['HTML/CSS/JavaScript', 'React', 'Accessibility (WCAG)', 'Project Mentoring'], date '2027-03-01'),
    ('00000000-0000-4000-a000-000000000008'::uuid, '00000000-0000-4000-9000-000000000008'::uuid,
     'Sign Language Instructor',
     'Facilitate structured ISL and ASL courses for students, parents, and partner school staff, emphasizing Deaf culture and conversational fluency.',
     array['Sign Language', 'ISL', 'ASL'], 'Certified ISL / ASL Trainer (ISLRTC / RCI)', '2+ years', 'ISL / ASL', 'Hybrid',
     '₹32,000 – ₹48,000 / month', 'Mumbai, Maharashtra', 'Part-time',
     array['ISL Grammar', 'ASL Conversation', 'Deaf Culture', 'Family & Staff Training'], date '2027-02-28')
)
insert into jobs (
  id, institution_id, title, description, subjects, required_qualifications, experience_required,
  sign_language, teaching_mode, compensation, location, employment_type, required_skills, deadline, is_demo, status
)
select
  id, institution_id, title, description, subjects, required_qualifications, experience_required,
  sign_language, teaching_mode, compensation, location, employment_type, required_skills, deadline, true, 'open'
from demo_jobs
on conflict (id) do update
  set title = excluded.title,
      description = excluded.description,
      subjects = excluded.subjects,
      required_qualifications = excluded.required_qualifications,
      experience_required = excluded.experience_required,
      sign_language = excluded.sign_language,
      teaching_mode = excluded.teaching_mode,
      compensation = excluded.compensation,
      location = excluded.location,
      employment_type = excluded.employment_type,
      required_skills = excluded.required_skills,
      deadline = excluded.deadline,
      is_demo = true,
      status = 'open';
