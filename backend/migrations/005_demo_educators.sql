-- Run after 004_marketplace.sql in the Supabase SQL editor.
-- Adds time_slots + is_demo flag and seeds 8 sample demo educator profiles.
-- Note: Demo accounts have verification='unverified' and is_demo=true so they are
-- never represented as genuinely verified educators.

alter table educator_profiles
  add column if not exists time_slots text,
  add column if not exists is_demo boolean not null default false;

with demo(id, full_name, email, location, avatar_url, headline, bio, qualifications, experience_years, subjects, sign_language, spoken_languages, teaching_mode, availability, time_slots, hourly_fee, currency) as (
  values
    ('00000000-0000-4000-8000-000000000001'::uuid, 'Dr. Ananya Deshmukh', 'ananya.demo@signteach.example', 'Bengaluru, Karnataka', '/avatars/edu-1.jpg',
     'Senior Mathematics & Physics Educator (ISL)',
     'Specialises in visual mathematics and physics instruction in Indian Sign Language for high-school and undergraduate Deaf learners.',
     '["Ph.D. Physics", "B.Ed (Special Education - HI)"]'::jsonb, 11,
     array['Mathematics', 'Physics'], 'ISL, ASL', array['English', 'Hindi', 'Marathi'],
     'both'::teach_mode, '["Mon", "Tue", "Thu", "Sat"]'::jsonb, '9:00 AM – 12:00 PM, 5:00 PM – 7:30 PM', 900, 'INR'),
    ('00000000-0000-4000-8000-000000000002'::uuid, 'Rohan Kulkarni', 'rohan.demo@signteach.example', 'Pune, Maharashtra', '/avatars/edu-2.svg',
     'Software Engineer & Coding Mentor in ISL',
     'Teaches Python, web development, and technical interview preparation through bilingual ISL and live visual code walkthroughs.',
     '["M.Tech Computer Science", "RCI Certified ISL Interpreter"]'::jsonb, 7,
     array['Computer Science', 'Python', 'Web Development'], 'ISL', array['English', 'Marathi', 'Hindi'],
     'online'::teach_mode, '["Mon", "Wed", "Fri", "Sun"]'::jsonb, '6:00 PM – 9:00 PM', 1200, 'INR'),
    ('00000000-0000-4000-8000-000000000003'::uuid, 'Meera Nair', 'meera.demo@signteach.example', 'Kochi, Kerala', '/avatars/edu-3.svg',
     'English Literacy & Sign Language Specialist',
     'Focuses on English literacy, academic writing, and foundational ISL fluency for school-age learners and their families.',
     '["M.A. English Literature", "Diploma in Deaf Education"]'::jsonb, 9,
     array['English', 'Academic Writing', 'Sign Language'], 'ISL, BSL', array['English', 'Malayalam'],
     'both'::teach_mode, '["Tue", "Wed", "Thu", "Sat"]'::jsonb, '10:00 AM – 1:00 PM, 4:00 PM – 6:30 PM', 750, 'INR'),
    ('00000000-0000-4000-8000-000000000004'::uuid, 'David Chen', 'david.demo@signteach.example', 'Singapore (Remote)', '/avatars/edu-4.svg',
     'Bilingual STEM & Lab Simulation Educator',
     'Creates interactive visual lab simulations and concept-mapping lessons in ASL and SgSL for Deaf and hard-of-hearing STEM students.',
     '["M.Sc. Biochemistry", "Certified Deaf Educator"]'::jsonb, 8,
     array['Science', 'Chemistry', 'Biology'], 'ASL, SgSL', array['English', 'Mandarin'],
     'online'::teach_mode, '["Mon", "Tue", "Wed", "Thu"]'::jsonb, '8:00 AM – 11:30 AM, 7:00 PM – 9:00 PM', 35, 'USD'),
    ('00000000-0000-4000-8000-000000000005'::uuid, 'Priya Sharma', 'priya.demo@signteach.example', 'New Delhi, Delhi', '/avatars/edu-5.svg',
     'History & Social Studies Classroom Educator',
     'In-person and visual storytelling educator helping secondary students master history, civics, and board exam preparation in ISL.',
     '["M.A. History", "B.Ed Hearing Impairment"]'::jsonb, 6,
     array['History', 'Civics', 'Social Studies'], 'ISL', array['Hindi', 'English'],
     'offline'::teach_mode, '["Mon", "Wed", "Fri", "Sat"]'::jsonb, '9:30 AM – 1:30 PM', 650, 'INR'),
    ('00000000-0000-4000-8000-000000000006'::uuid, 'Samuel Okafor', 'samuel.demo@signteach.example', 'London, UK (Remote)', '/avatars/edu-6.svg',
     'Visual Arts, Design & BSL Educator',
     'Visual artist and Deaf culture educator teaching digital illustration, visual design principles, and British Sign Language conversation.',
     '["B.A. Fine Arts", "Level 6 BSL Certificate"]'::jsonb, 10,
     array['Art', 'Graphic Design', 'Sign Language'], 'BSL, ASL', array['English'],
     'online'::teach_mode, '["Tue", "Thu", "Fri", "Sun"]'::jsonb, '11:00 AM – 3:00 PM, 6:00 PM – 8:00 PM', 30, 'GBP'),
    ('00000000-0000-4000-8000-000000000007'::uuid, 'Kavita Iyer', 'kavita.demo@signteach.example', 'Chennai, Tamil Nadu', '/avatars/edu-7.svg',
     'Commerce, Accounting & Mathematics Tutor',
     'Supports senior secondary learners with accessible step-by-step accounting, economics, and mathematics tutoring in ISL and Tamil.',
     '["M.Com", "B.Ed Special Education (HI)"]'::jsonb, 12,
     array['Mathematics', 'Accounting', 'Economics'], 'ISL', array['Tamil', 'English'],
     'both'::teach_mode, '["Mon", "Tue", "Thu", "Fri"]'::jsonb, '4:30 PM – 8:30 PM', 850, 'INR'),
    ('00000000-0000-4000-8000-000000000008'::uuid, 'Elena Martinez', 'elena.demo@signteach.example', 'Austin, TX (Remote)', '/avatars/edu-8.svg',
     'Early Childhood & Bilingual ASL/Spanish Educator',
     'Partners with families and primary learners on early visual language acquisition, bilingual ASL/Spanish literacy, and school readiness.',
     '["M.Ed. Deaf & Hard of Hearing Education"]'::jsonb, 8,
     array['Sign Language', 'Spanish', 'Early Childhood'], 'ASL, LSM', array['English', 'Spanish'],
     'online'::teach_mode, '["Wed", "Fri", "Sat", "Sun"]'::jsonb, '9:00 AM – 1:00 PM, 3:00 PM – 6:00 PM', 40, 'USD')
),
ins_users as (
  insert into users (id, full_name, email, password_hash, role, location, avatar_url)
  select id, full_name, email, crypt('DemoEducator123!', gen_salt('bf')), 'educator'::user_role, location, avatar_url
  from demo
  on conflict (email) do update
    set full_name = excluded.full_name,
        location = excluded.location,
        avatar_url = excluded.avatar_url
  returning id
)
insert into educator_profiles (
  user_id, headline, bio, qualifications, experience_years, subjects, sign_language,
  spoken_languages, teaching_mode, availability, time_slots, hourly_fee, currency, is_demo, verification
)
select
  d.id, d.headline, d.bio, d.qualifications, d.experience_years, d.subjects, d.sign_language,
  d.spoken_languages, d.teaching_mode, d.availability, d.time_slots, d.hourly_fee, d.currency, true, 'unverified'::verify_status
from demo d
on conflict (user_id) do update
  set headline = excluded.headline,
      bio = excluded.bio,
      qualifications = excluded.qualifications,
      experience_years = excluded.experience_years,
      subjects = excluded.subjects,
      sign_language = excluded.sign_language,
      spoken_languages = excluded.spoken_languages,
      teaching_mode = excluded.teaching_mode,
      availability = excluded.availability,
      time_slots = excluded.time_slots,
      hourly_fee = excluded.hourly_fee,
      currency = excluded.currency,
      is_demo = true,
      verification = 'unverified'::verify_status;
