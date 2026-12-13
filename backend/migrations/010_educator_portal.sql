-- Run after 009_classes_1_to_7.sql.
-- Adds full educator profile fields (phone, isl_level, previous_experience, intro_video_url),
-- student_progress evaluation fields, intro_video file kind, and sample educator portal data.

alter table users
  add column if not exists phone text;

alter table educator_profiles
  add column if not exists isl_level text,
  add column if not exists previous_experience text,
  add column if not exists intro_video_url text;

alter table student_progress
  add column if not exists teacher_feedback text,
  add column if not exists reviewed boolean not null default false;

alter table files drop constraint if exists files_kind_check;
alter table files add constraint files_kind_check
  check (kind in ('avatar','resume','certificate','lesson','material','intro_video'));

-- Enrich demo educator profile (educator.demo@signteach.example)
update users
set phone = coalesce(phone, '+91-98450-12345')
where id = '00000000-0000-4000-8000-000000000099'::uuid;

update educator_profiles
set isl_level = coalesce(isl_level, 'Advanced (RCI Certified)'),
    previous_experience = coalesce(previous_experience, '6 years teaching Deaf & hard-of-hearing learners across Classes 1–10 in Bengaluru inclusive schools.'),
    live_class_url = coalesce(live_class_url, 'https://meet.jit.si/SignTeach-Live-ISL-Classroom'),
    school_approved = true
where user_id = '00000000-0000-4000-8000-000000000099'::uuid;

-- Seed sample class request & student progress for the demo educator so the dashboard shows live activity
insert into class_requests (id, student_id, educator_id, subject, message, scheduled_at, status)
values
  ('00000000-0000-4000-e000-000000000001'::uuid,
   '00000000-0000-4000-8000-000000000098'::uuid,
   '00000000-0000-4000-8000-000000000099'::uuid,
   'Class 8 Maths: Linear Equations',
   'Would like extra visual practice with balancing equations in ISL.',
   now() + interval '1 day',
   'accepted'),
  ('00000000-0000-4000-e000-000000000002'::uuid,
   '00000000-0000-4000-8000-000000000098'::uuid,
   '00000000-0000-4000-8000-000000000099'::uuid,
   'Class 9 Science: Motion & Speed',
   'Requesting a 1-on-1 doubt-clearing session before exam.',
   now() + interval '2 days',
   'pending')
on conflict (id) do nothing;

insert into student_progress (id, student_id, lesson_id, video_completed, quiz_score, quiz_passed, reviewed)
values
  ('00000000-0000-4000-f000-000000000001'::uuid,
   '00000000-0000-4000-8000-000000000098'::uuid,
   '00000000-0000-4000-c000-000000000001'::uuid,
   true, 100, true, false)
on conflict (student_id, lesson_id) do nothing;
