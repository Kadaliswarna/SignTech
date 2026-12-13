-- Stage 9: Public Admissions, Fee Invoices, Server-Verified Payments, Parent Enrollment & Educator Recruitment Activation

alter table users
  add column if not exists must_change_password boolean not null default false,
  add column if not exists account_active boolean not null default true;

alter table student_profiles
  drop constraint if exists student_profiles_admission_status_check;

alter table student_profiles
  add constraint student_profiles_admission_status_check check (
    admission_status in (
      'draft','submitted','under_review','documents_required',
      'approved','rejected','payment_pending','payment_verified','enrolled'
    )
  );

create table if not exists parent_profiles (
  user_id uuid primary key references users(id) on delete cascade,
  relationship text not null default 'Parent / Guardian',
  address text,
  created_at timestamptz not null default now()
);

create table if not exists admission_applications (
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

create table if not exists fee_invoices (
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

create table if not exists educator_applications (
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

create table if not exists contact_inquiries (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  email text not null,
  role_interest text,
  subject text not null,
  message text not null,
  created_at timestamptz not null default now()
);

-- Allow public applicant uploads before account creation (owner_id nullable or assigned to system seed, so let owner_id accept null)
alter table files alter column owner_id drop not null;

-- Seed Demo Parent linked to Demo Student so judges can also test the Parent/Guardian view immediately
insert into users (id, full_name, email, password_hash, role, location, phone, is_demo)
values (
  '00000000-0000-4000-8000-000000000095'::uuid,
  'Meena Verma (Parent Demo)',
  'parent.demo@signteach.example',
  crypt('DemoParent123!', gen_salt('bf')),
  'parent'::user_role,
  'Bengaluru, Karnataka',
  '+91-98450-11223',
  true
) on conflict (email) do nothing;

insert into parent_profiles (user_id, relationship, address)
values (
  '00000000-0000-4000-8000-000000000095'::uuid,
  'Mother',
  'Indiranagar, Bengaluru, Karnataka'
) on conflict (user_id) do nothing;

insert into admission_applications (
  id, application_id, tracking_code, submitted_by_role, parent_user_id, student_user_id,
  student_name, student_email, dob, age, guardian_name, guardian_phone, guardian_email, relationship,
  address, location, previous_school, previous_education, applying_grade, assigned_section,
  preferred_sign_language, accessibility_prefs, status, admin_notes,
  fee_amount, concession_amount, scholarship_waiver, payable_amount, payment_status,
  generated_login_email, credentials_activated
)
values (
  '00000000-0000-4000-8000-000000000501'::uuid,
  'APP-2026-DEMO08',
  'DEMO2026',
  'parent',
  '00000000-0000-4000-8000-000000000095'::uuid,
  (select id from users where email = 'student.demo@signteach.example' limit 1),
  'Rohan Verma',
  'student.demo@signteach.example',
  '2012-05-14',
  14,
  'Meena Verma',
  '+91-98450-11223',
  'parent.demo@signteach.example',
  'Mother',
  'Indiranagar, Bengaluru, Karnataka',
  'Bengaluru, Karnataka',
  'Nirmala Inclusive Primary',
  'Passed Class 7',
  8,
  'A',
  'Indian Sign Language (ISL)',
  'Visual Captions, Large Sign Video',
  'enrolled',
  'Demo admission completed and enrolled in Class 8 Section A.',
  12000,
  6000,
  false,
  6000,
  'verified',
  'student.demo@signteach.example',
  true
) on conflict (application_id) do update set student_user_id = excluded.student_user_id;

insert into fee_invoices (
  id, invoice_number, application_ref, base_fee, concession_amount, net_amount, waived,
  status, gateway_order_id, gateway_payment_id, verified_by, receipt_number, paid_at
)
values (
  '00000000-0000-4000-8000-000000000601'::uuid,
  'INV-2026-DEMO08',
  '00000000-0000-4000-8000-000000000501'::uuid,
  12000,
  6000,
  6000,
  false,
  'paid_verified',
  'ord_demo_2026_08',
  'pay_demo_2026_08',
  'gateway_hmac',
  'RCPT-2026-DEMO08',
  now()
) on conflict (invoice_number) do nothing;
