import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api.js'
import {
  ArrowRight,
  Award,
  BookOpen,
  Captions,
  Contrast,
  GraduationCap,
  Heart,
  Keyboard,
  Languages,
  Layers,
  Lock,
  MessageSquareText,
  Phone,
  Play,
  ShieldCheck,
  UserPlus,
  Users,
  Video,
  Volume2,
} from 'lucide-react'

const FALLBACK_STATS = {
  educators: '45+',
  students: '320+',
  courses: '40+',
  lessons: '250+',
}

const SUBJECTS_BY_TRACK = {
  primary: ['Indian Sign Language', 'Visual Mathematics', 'Environmental Science', 'English Literacy', 'Art & Expression'],
  middle: ['Indian Sign Language', 'Mathematics', 'Science', 'English Communication', 'Computer Science', 'Social Studies'],
  secondary: ['Indian Sign Language', 'Mathematics', 'Physics', 'Chemistry', 'Biology', 'Computer Science', 'English'],
}

const Section = ({ id, title, sub, children }) => (
  <section id={id} className="mx-auto max-w-7xl px-5 pt-20 scroll-mt-20">
    <h2 className="text-3xl md:text-4xl font-extrabold text-navy">{title}</h2>
    {sub && <p className="mt-2 text-navy/70 max-w-2xl">{sub}</p>}
    <div className="mt-8">{children}</div>
  </section>
)

export default function Landing() {
  const [stats, setStats] = useState(null)
  const [grade, setGrade] = useState(8)

  useEffect(() => {
    api('/stats/public')
      .then(d => {
        const hasReal = d && Object.values(d).some(v => Number(v) > 0)
        setStats(hasReal ? d : FALLBACK_STATS)
      })
      .catch(() => setStats(FALLBACK_STATS))
  }, [])

  const track = grade <= 5 ? 'primary' : grade <= 8 ? 'middle' : 'secondary'

  const S = [
    ['educators', 'Appointed Deaf Educators', Users],
    ['students', 'Enrolled School Students', GraduationCap],
    ['courses', 'Classes & Subjects (1–10)', BookOpen],
    ['lessons', 'Published ISL Lessons', Play],
  ]

  return (
    <div id="home">
      {/* 1. Public Hero */}
      <section className="relative overflow-hidden bg-gradient-to-r from-[#F4F8FB] via-[#F7FAFC] to-white">
        <div className="hidden lg:block absolute inset-y-0 right-0 w-[64%] pointer-events-none select-none">
          <img
            src="/hero-classroom.jpg"
            alt="Indian Sign Language educator teaching Deaf students in an online SignTeach classroom"
            className="h-full w-full object-cover object-center"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#F4F8FB] via-[#F4F8FB]/55 to-transparent w-1/2" />
          <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-white/70 to-transparent" />
        </div>

        <div className="relative mx-auto max-w-7xl px-5 pt-12 pb-16 lg:py-20 grid lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-6 z-10">
            <svg className="w-8 h-6 text-teal mb-1 -ml-2" viewBox="0 0 36 28" fill="none" aria-hidden="true">
              <path d="M8 22L3 12M16 17L14 5M25 20L31 12" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" />
            </svg>

            <h1 className="text-4xl sm:text-5xl lg:text-[3.5rem] font-extrabold leading-[1.08] tracking-tight text-navy">
              Every Voice<br />
              Deserves a<br />
              <span className="text-teal">Classroom.</span>
            </h1>

            <p className="mt-5 text-lg text-navy/75 max-w-md leading-relaxed">
              SignTeach is an independent online school for Deaf and hard-of-hearing learners (Classes 1–10), taught in Indian Sign Language by appointed Deaf educators.
            </p>

            {/* Clear Primary Public Entry Points */}
            <div className="mt-8 flex flex-wrap gap-3">
              <Link to="/admissions?mode=student" className="btn-primary !px-5 !py-3 text-sm">
                <GraduationCap size={17} />
                <span>Student Admission</span>
                <ArrowRight size={16} />
              </Link>
              <Link to="/admissions?mode=parent" className="btn-outline !px-5 !py-3 text-sm">
                <Users size={17} />
                <span>Parent / Guardian Enrollment</span>
              </Link>
              <Link to="/apply-educator" className="btn-outline !px-5 !py-3 text-sm">
                <UserPlus size={17} />
                <span>Become an Educator</span>
              </Link>
              <Link to="/login?portal=admin" className="inline-flex items-center gap-1.5 rounded-full px-4 py-3 text-sm font-bold text-navy/80 hover:text-teal">
                <Lock size={15} /> Authorized Admin Login
              </Link>
            </div>
          </div>

          <div className="lg:col-span-6 relative">
            <div className="hidden lg:flex flex-col items-start pl-10 -mt-36 pointer-events-none select-none">
              <div className="inline-flex items-center gap-1.5 rounded-2xl bg-white/90 backdrop-blur-sm px-4 py-2 shadow-sm border border-lavender text-navy text-sm font-semibold italic">
                <span>Inclusive Online School<br />for a Brighter Future</span>
                <Heart size={15} className="text-lavender-600 shrink-0 mt-3" />
              </div>
              <svg className="w-12 h-10 text-navy/70 ml-16 mt-1" viewBox="0 0 56 44" fill="none" aria-hidden="true">
                <path d="M6 4C10 22 26 32 46 34" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                <path d="M39 27L48 34L38 39" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </div>

            <div className="lg:hidden rounded-2xl overflow-hidden shadow-md border border-navy/10">
              <img
                src="/hero-classroom.jpg"
                alt="Indian Sign Language educator teaching Deaf students in an online SignTeach classroom"
                className="w-full h-64 sm:h-80 object-cover"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Stats Strip */}
      <section className="relative z-10 mx-auto max-w-7xl px-5 -mt-7">
        <dl className="rounded-2xl bg-white shadow-[0_8px_30px_rgba(11,31,58,0.07)] border border-navy/10 grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-navy/10">
          {S.map(([k, l, Icon]) => (
            <div key={k} className="flex items-center gap-4 px-6 py-5">
              <div className="h-11 w-11 rounded-xl bg-teal-50 text-teal grid place-items-center shrink-0">
                <Icon size={22} />
              </div>
              <div>
                <dd className="text-2xl sm:text-[1.7rem] font-extrabold text-navy leading-tight">
                  {stats ? (stats[k] ?? '–') : '…'}
                </dd>
                <dt className="text-xs sm:text-sm text-navy/70 font-medium">{l}</dt>
              </div>
            </div>
          ))}
        </dl>
      </section>

      {/* 2. Quick Jump Bar covering all Public Website Sections */}
      <div className="mx-auto max-w-7xl px-5 pt-10 flex flex-wrap gap-2 text-xs font-bold">
        {[
          ['#about', 'About SignTeach'],
          ['#programs', 'Our Education Programs'],
          ['#classes', 'Classes & Subjects'],
          ['#visual-learning', 'Visual Learning'],
          ['#isl-learning', 'Indian Sign Language Learning'],
        ].map(([href, label]) => (
          <a key={href} href={href} className="rounded-full bg-mist border border-navy/10 px-3.5 py-1.5 text-navy hover:border-teal hover:text-teal transition">
            {label}
          </a>
        ))}
        <Link to="/admissions?mode=student" className="rounded-full bg-teal-50 border border-teal/20 px-3.5 py-1.5 text-teal-600">Student Admissions</Link>
        <Link to="/admissions?mode=parent" className="rounded-full bg-lavender/40 border border-lavender px-3.5 py-1.5 text-lavender-600">Parent Enrollment</Link>
        <Link to="/apply-educator" className="rounded-full bg-mist border border-navy/10 px-3.5 py-1.5 text-navy hover:border-teal">Become an Educator</Link>
        <Link to="/contact" className="rounded-full bg-mist border border-navy/10 px-3.5 py-1.5 text-navy hover:border-teal">Contact Us</Link>
        <Link to="/login" className="rounded-full bg-navy text-white px-3.5 py-1.5">Login</Link>
      </div>

      {/* 3. About SignTeach + 4 Clear Public Entry Points */}
      <Section id="about" title="About SignTeach" sub="Structured, verified online schooling before portal activation — protecting every student and classroom.">
        <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-4">
          <div className="card border-t-4 border-t-teal flex flex-col justify-between">
            <div>
              <GraduationCap className="text-teal mb-3" size={26} />
              <h3 className="text-lg font-extrabold text-navy">1. Student Admission</h3>
              <p className="text-sm text-navy/75 mt-1.5">Deaf &amp; hard-of-hearing learners apply directly with documents, get an Application ID, and receive Student Portal credentials once approved &amp; enrolled.</p>
            </div>
            <Link to="/admissions?mode=student" className="btn-primary !py-2 text-xs mt-4">Apply as Student</Link>
          </div>
          <div className="card border-t-4 border-t-lavender-600 flex flex-col justify-between">
            <div>
              <Users className="text-lavender-600 mb-3" size={26} />
              <h3 className="text-lg font-extrabold text-navy">2. Parent / Guardian Enrollment</h3>
              <p className="text-sm text-navy/75 mt-1.5">Parents register to enroll one or more children, track review, settle approved invoices securely, download receipts, and monitor school progress.</p>
            </div>
            <Link to="/admissions?mode=parent" className="btn-outline !py-2 text-xs mt-4">Parent Enrollment</Link>
          </div>
          <div className="card border-t-4 border-t-navy flex flex-col justify-between">
            <div>
              <UserPlus className="text-navy mb-3" size={26} />
              <h3 className="text-lg font-extrabold text-navy">3. Become an Educator</h3>
              <p className="text-sm text-navy/75 mt-1.5">Qualified Deaf &amp; ISL educators submit qualifications and demos. Accounts &amp; teaching classes unlock only after Admin interview and formal appointment.</p>
            </div>
            <Link to="/apply-educator" className="btn-outline !py-2 text-xs mt-4">Apply to Teach</Link>
          </div>
          <div className="card border-t-4 border-t-teal/60 flex flex-col justify-between">
            <div>
              <ShieldCheck className="text-teal mb-3" size={26} />
              <h3 className="text-lg font-extrabold text-navy">4. Authorized Admin Login</h3>
              <p className="text-sm text-navy/75 mt-1.5">Authorized administrators verify admissions, set fee concessions/waivers, verify payments, appoint educators, and assign classes &amp; timetables.</p>
            </div>
            <Link to="/login?portal=admin" className="btn-outline !py-2 text-xs mt-4">Admin Sign In</Link>
          </div>
        </div>
      </Section>

      {/* 4. Our Education Programs */}
      <Section id="programs" title="Our Education Programs" sub="Age-appropriate pathways from Class 1 through Class 10 taught directly in Indian Sign Language.">
        <div className="grid gap-5 md:grid-cols-3">
          {[
            ['Primary School (Classes 1–5)', 'Foundational ISL literacy, visual numeracy, storytelling, science discovery, and daily guided practice.', 'Foundation'],
            ['Middle School (Classes 6–8)', 'Structured Mathematics, Physical & Biological Sciences, English comprehension, and Computer Science in ISL.', 'Core Bridge'],
            ['Secondary School (Classes 9–10)', 'Exam readiness, Physics, Chemistry, Biology, Mathematics labs, timed assessments, and QR verified transcripts.', 'Board Prep'],
          ].map(([t, desc, badge]) => (
            <div key={t} className="card space-y-2">
              <span className="rounded-full bg-teal-50 text-teal-600 px-3 py-0.5 text-xs font-bold">{badge}</span>
              <h3 className="text-xl font-extrabold text-navy">{t}</h3>
              <p className="text-sm text-navy/75">{desc}</p>
            </div>
          ))}
        </div>
      </Section>

      {/* 5. Classes and Subjects */}
      <Section id="classes" title="Classes and Subjects" sub="Select any standard (Class 1–10) to preview SignTeach school subjects.">
        <div className="card space-y-5">
          <div className="flex flex-wrap gap-2">
            {[1,2,3,4,5,6,7,8,9,10].map(g => (
              <button
                key={g}
                type="button"
                onClick={() => setGrade(g)}
                className={`rounded-full px-4 py-1.5 text-sm font-bold transition ${grade === g ? 'bg-teal text-white' : 'bg-mist text-navy hover:bg-teal-50'}`}
              >
                Class {g}
              </button>
            ))}
          </div>
          <div>
            <p className="text-xs font-bold uppercase tracking-wide text-teal-600 mb-2">Class {grade} Subjects ({track} Program)</p>
            <ul className="flex flex-wrap gap-2.5">
              {SUBJECTS_BY_TRACK[track].map(sub => (
                <li key={sub} className="rounded-xl bg-lavender/40 border border-lavender px-4 py-2 text-sm font-bold text-navy flex items-center gap-2">
                  <Layers size={15} className="text-teal" /> {sub}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </Section>

      {/* 6. Visual Learning & 7. Indian Sign Language Learning */}
      <Section id="visual-learning" title="Visual Learning Architecture" sub="Designed from the ground up so Deaf learners never depend on audio.">
        <ul className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {[
            [Video, 'HD WebRTC Sign Video', 'Clear framing of signing hands and facial expressions during every live class.'],
            [MessageSquareText, 'Synced Interactive Whiteboard', 'Teachers and students sketch diagrams, equations, and geometry live together.'],
            [Captions, 'Captioned ISL Video Modules', 'Every recorded lesson includes VTT captions, visual summaries, and PDF diagrams.'],
            [Volume2, 'Zero Audio-Only Alerts', 'Hand-raise indicators, attendance banners, and notifications are 100% visual.'],
            [Keyboard, 'Keyboard & Screen Navigation', 'Clean tab flows, readable typography, and focus states across all pages.'],
            [Contrast, 'High-Contrast & Large Text Toggle', 'Accessible switcher in the header adapts text scaling and contrast instantly.'],
          ].map(([I, title, desc]) => (
            <li key={title} className="card space-y-2">
              <I className="text-teal" size={22} />
              <h3 className="font-bold text-navy">{title}</h3>
              <p className="text-sm text-navy/75">{desc}</p>
            </li>
          ))}
        </ul>
      </Section>

      <Section id="isl-learning" title="Indian Sign Language Learning" sub="Bilingual Deaf education bridging fluent ISL fluency with written English and STEM mastery.">
        <div className="card bg-gradient-to-r from-lavender/35 via-white to-teal-50/40 grid gap-6 md:grid-cols-2 items-center">
          <div className="space-y-3">
            <Languages className="text-teal" size={30} />
            <h3 className="text-2xl font-extrabold text-navy">Taught Directly in ISL — Never Just Translated</h3>
            <p className="text-sm text-navy/80 leading-relaxed">
              SignTeach educators teach Mathematics, Science, Computer Science, and Language directly through Indian Sign Language supported by visual concept maps, structured chapter notes, and step-by-step ISL demonstrations.
            </p>
            <div className="flex flex-wrap gap-3 pt-1">
              <Link to="/admissions" className="btn-primary !py-2 text-sm">Start Admission Application</Link>
              <Link to="/admissions?mode=track" className="btn-outline !py-2 text-sm">Track Application / Pay Fee</Link>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3 text-sm">
            {[
              [Award, 'QR Verified Transcripts'],
              [BookOpen, 'Bilingual ISL + Text Notes'],
              [Users, 'Small Class Sections'],
              [Phone, 'Dedicated Parent Updates'],
            ].map(([I, t]) => (
              <div key={t} className="rounded-xl bg-white p-4 border border-navy/10 flex items-center gap-2.5 font-bold text-navy">
                <I size={18} className="text-teal shrink-0" />
                <span>{t}</span>
              </div>
            ))}
          </div>
        </div>
      </Section>
    </div>
  )
}
