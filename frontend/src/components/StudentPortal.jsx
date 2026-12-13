import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Award,
  Bell,
  BookOpen,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Download,
  FileText,
  GraduationCap,
  LayoutDashboard,
  MessageSquare,
  Play,
  Settings,
  Timer,
  Upload,
  UserCheck,
  Video,
} from 'lucide-react'
import { api, openAttachment, openFile } from '../api.js'
import { useAuth } from '../auth.jsx'
import FileField from './FileField.jsx'
import CaptionedVideo from './CaptionedVideo.jsx'
import QrBadge from './QrBadge.jsx'

const ADMISSION_STEPS = [
  ['pending_allocation', 'Pending Allocation'],
  ['submitted', 'Submitted'],
  ['under_review', 'Under Review'],
  ['approved', 'Approved'],
  ['payment_verified', 'Payment Verified'],
  ['enrolled', 'Enrolled & Allocated'],
]

const TABS = [
  ['dashboard', 'Dashboard', LayoutDashboard],
  ['classes', 'My Classes', GraduationCap],
  ['materials', 'Learning Materials', BookOpen],
  ['assignments', 'Assignments', ClipboardCheck],
  ['exams', 'Examinations', Timer],
  ['attendance', 'Attendance', Calendar],
  ['report', 'Report Card', Award],
  ['communication', 'Communication', MessageSquare],
  ['profile', 'Profile & Settings', Settings],
]

function StatusBadge({ status }) {
  const s = (status || '').toLowerCase()
  const cls =
    s === 'enrolled' || s === 'approved' || s === 'present' || s === 'published' || s === 'evaluated'
      ? 'bg-teal-50 text-teal-600'
      : s === 'rejected' || s === 'absent'
        ? 'bg-red-50 text-red-700'
        : 'bg-lavender text-lavender-600'
  return <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold capitalize ${cls}`}>{String(status || '').replace(/_/g, ' ')}</span>
}

function ExamRunner({ exam, onSubmit, onCancel }) {
  const [answers, setAnswers] = useState({})
  const [secondsLeft, setSecondsLeft] = useState((exam.duration_minutes || 30) * 60)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const id = setInterval(() => setSecondsLeft(s => (s > 0 ? s - 1 : 0)), 1000)
    return () => clearInterval(id)
  }, [])

  const mins = String(Math.floor(secondsLeft / 60)).padStart(2, '0')
  const secs = String(secondsLeft % 60).padStart(2, '0')

  const handleSubmit = async (e) => {
    e.preventDefault()
    setBusy(true)
    try {
      const ordered = (exam.questions || []).map((q, idx) => {
        const val = answers[idx]
        if (q.q_type === 'mcq') return val !== undefined && val !== '' ? Number(val) : -1
        return val || ''
      })
      await onSubmit(exam.id, ordered)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="card border-2 border-teal space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-navy/10">
        <div>
          <p className="text-xs font-bold uppercase tracking-wide text-teal-600">{exam.subject} · Active Examination</p>
          <h3 className="text-2xl font-extrabold text-navy">{exam.title}</h3>
          {exam.instructions && <p className="text-sm text-navy/75 mt-1">{exam.instructions}</p>}
        </div>
        <div className={`rounded-2xl px-4 py-2 font-mono text-lg font-extrabold flex items-center gap-2 ${secondsLeft < 120 ? 'bg-red-50 text-red-700' : 'bg-teal-50 text-teal-600'}`}>
          <Clock size={18} /> {mins}:{secs}
        </div>
      </div>

      {(exam.questions || []).map((q, idx) => (
        <div key={q.id} className="rounded-xl bg-mist p-4 border border-navy/10 space-y-3">
          <p className="font-bold text-navy">{idx + 1}. {q.prompt} <span className="text-xs font-normal text-navy/60">({q.max_marks} marks)</span></p>
          {q.image_url && (
            <img src={q.image_url} alt={`Question ${idx + 1} visual`} className="max-h-56 rounded-lg border border-navy/10 bg-white" />
          )}
          {q.q_type === 'mcq' && (q.options || []).length > 0 ? (
            <div className="grid gap-2 sm:grid-cols-2">
              {q.options.map((opt, oi) => (
                <label key={oi} className={`flex items-center gap-2.5 rounded-xl border p-3 cursor-pointer text-sm ${String(answers[idx]) === String(oi) ? 'border-teal bg-teal-50 font-semibold' : 'border-navy/15 bg-white'}`}>
                  <input
                    type="radio"
                    name={`q-${q.id}`}
                    value={String(oi)}
                    checked={String(answers[idx]) === String(oi)}
                    onChange={e => setAnswers(a => ({ ...a, [idx]: e.target.value }))}
                    className="accent-teal h-4 w-4"
                  />
                  <span>{opt}</span>
                </label>
              ))}
            </div>
          ) : (
            <textarea
              rows="3"
              className="input bg-white"
              placeholder="Write your clear answer here…"
              value={answers[idx] || ''}
              onChange={e => setAnswers(a => ({ ...a, [idx]: e.target.value }))}
            />
          )}
        </div>
      ))}

      <div className="flex flex-wrap gap-3 justify-end">
        <button type="button" className="btn-outline" onClick={onCancel}>Cancel</button>
        <button className="btn-primary" disabled={busy}>{busy ? 'Submitting…' : 'Submit Examination Answers'}</button>
      </div>
    </form>
  )
}

export default function StudentPortal({ user: authUser }) {
  const { refreshUser, logout } = useAuth()
  const [data, setData] = useState(null)
  const [tab, setTab] = useState('dashboard')
  const [subjectFilter, setSubjectFilter] = useState('')
  const [activeExam, setActiveExam] = useState(null)
  const [quizAnswers, setQuizAnswers] = useState({})
  const [quizResults, setQuizResults] = useState({})
  const [subTexts, setSubTexts] = useState({})
  const [subFiles, setSubFiles] = useState({})
  const [notifPref, setNotifPref] = useState(true)
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')

  const load = () => api('/student/portal').then(setData).catch(e => setErr(e.message))

  useEffect(() => { load() }, [])

  const run = async (fn, note) => {
    setErr('')
    setMsg('')
    try {
      const res = await fn()
      if (note) setMsg(note)
      await load()
      return res
    } catch (e) {
      setErr(e.message)
      return null
    }
  }

  const saveAdmission = async (e, submitNow = true) => {
    e.preventDefault()
    const f = Object.fromEntries(new FormData(e.target))
    await run(
      () => api('/student/admission', {
        method: 'PUT',
        body: {
          full_name: f.full_name,
          dob: f.dob || null,
          phone: f.phone || null,
          address: f.address || null,
          parent_name: f.parent_name || null,
          parent_contact: f.parent_contact || null,
          parent_consent: true,
          previous_school: f.previous_school || null,
          previous_education: f.previous_education || null,
          applying_grade: Number(f.applying_grade) || 8,
          preferred_sign_language: f.preferred_sign_language || 'Indian Sign Language (ISL)',
          accessibility_prefs: f.accessibility_prefs || null,
          submit: submitNow,
        },
      }),
      submitNow ? 'Admission application submitted for Admin review.' : 'Admission draft saved.',
    )
    await refreshUser()
  }

  const saveProfile = async (e) => {
    e.preventDefault()
    const f = Object.fromEntries(new FormData(e.target))
    await run(
      () => api('/student/profile', {
        method: 'PUT',
        body: {
          full_name: f.full_name,
          phone: f.phone || null,
          address: f.address || null,
          parent_name: f.parent_name || null,
          parent_contact: f.parent_contact || null,
          preferred_sign_language: f.preferred_sign_language || null,
          accessibility_prefs: f.accessibility_prefs || null,
          notification_prefs: { visual_alerts: notifPref },
        },
      }),
      'Student profile & accessibility settings saved.',
    )
    await refreshUser()
  }

  const changePassword = async (e) => {
    e.preventDefault()
    const f = Object.fromEntries(new FormData(e.target))
    const ok = await run(
      () => api('/auth/change-password', {
        method: 'POST',
        body: { current_password: f.current_password, new_password: f.new_password },
      }),
      'Password updated successfully.',
    )
    if (ok) e.target.reset()
  }

  const sendMessage = async (e) => {
    e.preventDefault()
    const f = Object.fromEntries(new FormData(e.target))
    const ok = await run(
      () => api('/school/messages', {
        method: 'POST',
        body: { recipient_id: f.recipient_id || null, course_id: f.course_id || null, body: f.body },
      }),
      'Message sent.',
    )
    if (ok) e.target.reset()
  }

  const submitAssignment = async (e, aid) => {
    e.preventDefault()
    await run(
      () => api(`/student/assignments/${aid}/submit`, {
        method: 'POST',
        body: {
          answer_text: subTexts[aid] || null,
          file_url: subFiles[aid] ? `file-id:${subFiles[aid].id}` : null,
        },
      }),
      'Assignment submitted to your educator.',
    )
  }

  const submitExam = async (eid, answers) => {
    const res = await run(
      () => api(`/student/exams/${eid}/submit`, { method: 'POST', body: { answers } }),
      'Examination submitted successfully.',
    )
    if (res) setActiveExam(null)
  }

  const submitQuiz = async (lessonId, quizCount) => {
    const picks = quizAnswers[lessonId] || {}
    const arr = Array.from({ length: quizCount }, (_, i) => Number(picks[i] ?? -1))
    if (arr.some(v => v < 0)) {
      setErr('Please choose an answer for every question before submitting.')
      return
    }
    const res = await run(() => api(`/school/lessons/${lessonId}/quiz`, { method: 'POST', body: { answers: arr } }), 'Quiz evaluated!')
    if (res) setQuizResults(r => ({ ...r, [lessonId]: res }))
  }

  const downloadReportCard = () => {
    if (!data) return
    const { profile, report_card, stats, attendance, certificates } = data
    const presentCnt = (attendance || []).filter(a => a.status === 'present' || a.status === 'late').length
    const rows = (report_card || []).map(r => `<tr><td>${r.subject}</td><td>${r.exam_marks}</td><td>${r.assignment_marks}</td><td>${r.percentage ?? '–'}%</td><td>${r.grade}</td><td>${r.remark}</td></tr>`).join('')
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>SignTeach Report Card - ${profile.full_name}</title><style>body{font-family:system-ui,sans-serif;max-width:860px;margin:32px auto;color:#0B1F3A}h1{color:#0E8F83}table{width:100%;border-collapse:collapse;margin:18px 0}th,td{border:1px solid #cbd5e1;padding:10px;text-align:left}th{background:#f1f5f9}</style></head><body><h1>SignTeach Online School – Official Report Card</h1><p><strong>Student:</strong> ${profile.full_name} · <strong>Application ID:</strong> ${profile.application_id || 'N/A'} · <strong>Class:</strong> ${profile.applying_grade} Section ${profile.section || 'A'}</p><p><strong>Attendance:</strong> ${stats.attendance_pct}% (${presentCnt}/${(attendance || []).length} sessions)</p><table><thead><tr><th>Subject</th><th>Exams</th><th>Assignments</th><th>Overall %</th><th>Grade</th><th>Educator Remark</th></tr></thead><tbody>${rows}</tbody></table><p><strong>Certificates Earned:</strong> ${(certificates || []).map(c => c.cert_code).join(', ') || 'None yet'}</p></body></html>`
    const blob = new Blob([html], { type: 'text/html' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `SignTeach-ReportCard-${(profile.full_name || 'Student').replace(/\s+/g, '_')}.html`
    a.click()
  }

  const filteredMaterials = useMemo(() => {
    const mats = data?.lessons || []
    const courseById = Object.fromEntries((data?.courses || []).map(c => [c.id, c]))
    const enriched = mats.map(m => ({ ...m, subject: courseById[m.course_id]?.subject || 'General' }))
    return subjectFilter ? enriched.filter(m => m.subject === subjectFilter) : enriched
  }, [data, subjectFilter])

  if (!data) return <p className="py-10">{err || 'Loading Student Portal…'}</p>

  const { enrolled, profile, documents, stats, courses, timetable, assignments, exams, attendance, report_card, announcements, messages, remarks, certificates } = data
  const subjects = [...new Set((courses || []).map(c => c.subject))]

  // Admission Application Gate
  if (!enrolled) {
    return (
      <div className="space-y-8">
        <div className="card bg-gradient-to-r from-teal-50/70 via-white to-lavender/40 flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-sm font-bold text-teal-600">SignTeach Admission Portal</p>
            <h1 className="text-3xl font-extrabold text-navy">Welcome, {profile.full_name}</h1>
            <p className="text-sm text-navy/75 mt-1">
              Application ID: <code className="font-mono font-bold text-navy">{profile.application_id || 'Pending'}</code> · Academic modules unlock after Admin approves &amp; enrolls your application.
            </p>
          </div>
          <StatusBadge status={profile.admission_status} />
        </div>

        {msg && <p role="status" className="rounded-xl bg-teal-50 border border-teal/20 text-teal-600 p-3 font-semibold text-sm">{msg}</p>}
        {err && <p role="alert" className="rounded-xl bg-red-50 border border-red-200 text-red-700 p-3 text-sm">{err}</p>}

        <div className="card">
          <h2 className="text-xl font-bold text-navy mb-2">Enrollment &amp; Section Allocation Status</h2>
          {profile.admission_status === 'pending_allocation' && (
            <div className="mb-4 rounded-xl bg-lavender/40 border border-lavender p-4 text-sm text-navy space-y-1">
              <p className="font-extrabold text-lavender-600">Status: Pending Allocation</p>
              <p>Registered for <strong>Class {profile.applying_grade || '—'}</strong> · Guardian: {profile.parent_name || '—'} ({profile.parent_contact || '—'}). Classroom access, live classes, and learning materials will unlock once SignTeach Admin allocates your Class, Section (A or B), and Teacher.</p>
            </div>
          )}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
            {ADMISSION_STEPS.map(([k, label], idx) => {
              const curIdx = ADMISSION_STEPS.findIndex(([sk]) => sk === profile.admission_status)
              const active = k === profile.admission_status
              const passed = curIdx >= idx && profile.admission_status !== 'rejected'
              return (
                <div key={k} className={`rounded-xl p-3 border text-center text-xs font-bold ${active ? 'border-teal bg-teal-50 text-teal-600' : passed ? 'border-teal/30 bg-mist text-navy' : 'border-navy/10 text-navy/50'}`}>
                  {idx + 1}. {label}
                </div>
              )
            })}
          </div>
          {profile.admission_notes && (
            <p className="mt-4 rounded-xl bg-lavender/40 p-3 text-sm text-navy"><strong>Admin Note:</strong> {profile.admission_notes}</p>
          )}
        </div>

        <div className="grid gap-6 lg:grid-cols-3 items-start">
          <form onSubmit={e => saveAdmission(e, true)} className="card lg:col-span-2 grid gap-4 sm:grid-cols-2">
            <h2 className="text-xl font-bold text-navy sm:col-span-2">Online Admission Application Details</h2>
            <label className="block"><span className="font-semibold text-sm block mb-1">Student Full Name</span><input name="full_name" defaultValue={profile.full_name} required className="input" /></label>
            <label className="block"><span className="font-semibold text-sm block mb-1">Date of Birth</span><input name="dob" type="date" defaultValue={profile.dob || ''} className="input" /></label>
            <label className="block"><span className="font-semibold text-sm block mb-1">Phone Number</span><input name="phone" defaultValue={profile.phone || ''} className="input" /></label>
            <label className="block"><span className="font-semibold text-sm block mb-1">Applying Standard (Class 1–10)</span>
              <select name="applying_grade" defaultValue={profile.applying_grade || 8} className="input">{[1,2,3,4,5,6,7,8,9,10].map(n => <option key={n} value={n}>Class {n}</option>)}</select>
            </label>
            <label className="block sm:col-span-2"><span className="font-semibold text-sm block mb-1">Residential Address</span><input name="address" defaultValue={profile.address || ''} className="input" /></label>
            <label className="block"><span className="font-semibold text-sm block mb-1">Parent / Guardian Name</span><input name="parent_name" defaultValue={profile.parent_name || ''} className="input" /></label>
            <label className="block"><span className="font-semibold text-sm block mb-1">Guardian Contact Number</span><input name="parent_contact" defaultValue={profile.parent_contact || ''} className="input" /></label>
            <label className="block"><span className="font-semibold text-sm block mb-1">Previous School</span><input name="previous_school" defaultValue={profile.previous_school || ''} className="input" /></label>
            <label className="block"><span className="font-semibold text-sm block mb-1">Previous Education</span><input name="previous_education" defaultValue={profile.previous_education || ''} className="input" /></label>
            <label className="block"><span className="font-semibold text-sm block mb-1">Preferred Sign Language</span><input name="preferred_sign_language" defaultValue={profile.preferred_sign_language || 'Indian Sign Language (ISL)'} className="input" /></label>
            <label className="block"><span className="font-semibold text-sm block mb-1">Accessibility Preferences</span><input name="accessibility_prefs" defaultValue={Array.isArray(profile.accessibility_prefs) ? profile.accessibility_prefs.join(', ') : (profile.accessibility_prefs || '')} className="input" /></label>
            <div className="sm:col-span-2 flex flex-wrap gap-3">
              <button className="btn-primary">Submit / Update Application</button>
            </div>
          </form>

          <div className="card space-y-5">
            <h2 className="text-xl font-bold text-navy">Photo &amp; Supporting Documents</h2>
            <div>
              <p className="text-sm font-semibold mb-2">Profile Photograph</p>
              <FileField kind="avatar" accept="image/png,image/jpeg,image/webp" label="Upload Photo" onDone={() => { refreshUser(); load() }} />
            </div>
            <div>
              <p className="text-sm font-semibold mb-2">Admission Documents (Birth Cert / Previous Marks / Audiogram)</p>
              <FileField kind="admission_doc" accept=".pdf,image/*" label="Upload Document" onDone={() => load()} />
              <ul className="mt-3 space-y-2 text-sm">
                {(documents || []).map(d => (
                  <li key={d.id} className="flex items-center justify-between gap-2 rounded-lg bg-mist p-2">
                    <span className="truncate">{d.filename}</span>
                    <button type="button" onClick={() => openFile(d.id)} className="text-teal-600 font-semibold text-xs hover:underline">Open</button>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-8">
      {/* Enrolled Banner */}
      <div className="card bg-gradient-to-r from-teal-50/70 via-white to-lavender/40 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          {(profile.avatar_url || authUser?.avatar_url) ? (
            <img src={profile.avatar_url || authUser.avatar_url} alt={profile.full_name} className="h-16 w-16 rounded-full object-cover border-2 border-teal" />
          ) : (
            <div className="h-16 w-16 rounded-full bg-lavender grid place-items-center text-2xl font-extrabold text-lavender-600">{profile.full_name[0]}</div>
          )}
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold uppercase tracking-wide text-teal-600">SignTeach Student Portal</span>
              <StatusBadge status={profile.admission_status} />
            </div>
            <h1 className="text-3xl font-extrabold text-navy">Welcome, {profile.full_name}</h1>
            <p className="text-sm text-navy/75">
              Enrolled: <strong>Class {profile.applying_grade} · Section {profile.section || 'A'}</strong> · ID: <code className="font-mono">{profile.application_id || 'ST-ENROLLED'}</code>
            </p>
          </div>
        </div>
        <Link to="/school" className="btn-outline !py-2 text-sm">Full School Curriculum</Link>
      </div>

      {/* Tabs */}
      <nav aria-label="Student Portal sections" className="flex flex-wrap gap-2 border-b border-navy/10 pb-3">
        {TABS.map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold transition ${tab === id ? 'bg-teal text-white' : 'bg-white border border-navy/15 text-navy hover:border-teal hover:text-teal'}`}
          >
            <Icon size={15} /> {label}
          </button>
        ))}
      </nav>

      {msg && <p role="status" className="rounded-xl bg-teal-50 border border-teal/20 text-teal-600 p-3 font-semibold text-sm">{msg}</p>}
      {err && <p role="alert" className="rounded-xl bg-red-50 border border-red-200 text-red-700 p-3 text-sm">{err}</p>}

      {tab === 'dashboard' && (
        <div className="space-y-8">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="card border-l-4 border-l-teal">
              <p className="text-xs font-bold uppercase text-teal-600">My Class</p>
              <p className="text-2xl font-extrabold text-navy mt-1">Class {profile.applying_grade}</p>
            </div>
            <div className="card border-l-4 border-l-lavender-600">
              <p className="text-xs font-bold uppercase text-lavender-600">My Section</p>
              <p className="text-2xl font-extrabold text-navy mt-1">Section {profile.section || 'A'}</p>
            </div>
            <div className="card border-l-4 border-l-navy">
              <p className="text-xs font-bold uppercase text-navy/70">My Teacher</p>
              <p className="text-2xl font-extrabold text-navy mt-1">{profile.section_teacher || courses[0]?.teacher_name || 'Assigned Faculty'}</p>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="card"><p className="text-sm text-navy/70">Enrolled Subjects</p><p className="text-3xl font-extrabold text-navy mt-1">{stats.total_subjects}</p></div>
            <div className="card"><p className="text-sm text-navy/70">Pending Assignments</p><p className="text-3xl font-extrabold text-navy mt-1">{stats.pending_assignments}</p></div>
            <div className="card"><p className="text-sm text-navy/70">Attendance Rate</p><p className="text-3xl font-extrabold text-teal-600 mt-1">{stats.attendance_pct}%</p></div>
            <div className="card"><p className="text-sm text-navy/70">Learning Progress</p><p className="text-3xl font-extrabold text-navy mt-1">{stats.learning_progress}%</p></div>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <div className="card space-y-3">
              <h2 className="text-xl font-bold text-navy flex items-center gap-2"><Calendar className="text-teal" /> Weekly Class Timetable</h2>
              {timetable.length === 0 ? <p className="text-sm text-navy/70">No timetable slots published yet.</p> : (
                <ul className="space-y-2.5">
                  {timetable.map(t => (
                    <li key={t.id} className="rounded-xl bg-mist p-3 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-bold text-sm text-navy">{t.day_of_week} · {t.start_time} – {t.end_time}</p>
                        <p className="text-xs text-navy/75">{t.subject} ({t.course_title}) · Educator: {t.teacher_name || 'Assigned soon'}</p>
                      </div>
                      <Link to={`/classroom/course-${t.course_id}`} className="btn-primary !py-1.5 !px-3 text-xs"><Video size={14} /> Join Live Class</Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="card space-y-3">
              <h2 className="text-xl font-bold text-navy flex items-center gap-2"><Bell className="text-teal" /> Recent Announcements &amp; Notices</h2>
              {announcements.length === 0 ? <p className="text-sm text-navy/70">No new notifications.</p> : (
                <ul className="space-y-2.5">
                  {announcements.slice(0, 5).map(a => (
                    <li key={a.id} className="rounded-xl bg-mist p-3">
                      <div className="flex items-center justify-between gap-2">
                        <p className="font-bold text-sm text-navy">{a.title}</p>
                        <span className="text-[11px] font-semibold text-teal-600">{a.course_title || 'School Notice'}</span>
                      </div>
                      <p className="text-xs text-navy/80 mt-1">{a.body}</p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}

      {tab === 'classes' && (
        <div className="space-y-6">
          <div className="grid gap-5 md:grid-cols-2">
            {courses.map(c => (
              <div key={c.id} className="card space-y-3">
                <span className="rounded-full bg-teal-50 text-teal-600 px-2.5 py-0.5 text-xs font-bold">Class {c.grade} · Section {c.section || 'A'} · {c.subject}</span>
                <h3 className="text-xl font-extrabold text-navy">{c.title}</h3>
                <p className="text-sm text-navy/75">{c.description}</p>
                <p className="text-sm font-semibold text-navy">Educator: <span className="text-teal-600">{c.teacher_name || 'Faculty assigned'}</span></p>
                <div className="flex flex-wrap gap-2 pt-2">
                  <Link to={`/classroom/course-${c.id}`} className="btn-primary !py-2 text-sm"><Video size={15} /> Enter Live ISL Classroom</Link>
                  <button type="button" onClick={() => { setSubjectFilter(c.subject); setTab('materials') }} className="btn-outline !py-2 text-sm">Study Chapter Lessons</button>
                </div>
              </div>
            ))}
          </div>

          <div className="card">
            <h2 className="text-xl font-bold text-navy mb-3">Full Weekly Timetable</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr className="border-b border-navy/10 text-left text-navy/70"><th className="py-2 pr-4">Day</th><th className="py-2 pr-4">Time</th><th className="py-2 pr-4">Subject</th><th className="py-2 pr-4">Educator</th><th className="py-2">Room</th></tr></thead>
                <tbody>
                  {timetable.map(t => (
                    <tr key={t.id} className="border-b border-navy/5">
                      <td className="py-2.5 pr-4 font-bold">{t.day_of_week}</td>
                      <td className="py-2.5 pr-4">{t.start_time}–{t.end_time}</td>
                      <td className="py-2.5 pr-4">{t.subject}</td>
                      <td className="py-2.5 pr-4">{t.teacher_name || '—'}</td>
                      <td className="py-2.5"><Link to={`/classroom/course-${t.course_id}`} className="text-teal-600 font-semibold underline">{t.room_label || 'Live ISL Room'}</Link></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {tab === 'materials' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-2xl font-bold text-navy">Subject &amp; Chapter Learning Materials</h2>
            <select value={subjectFilter} onChange={e => setSubjectFilter(e.target.value)} className="input !w-auto">
              <option value="">All Subjects</option>
              {subjects.map(s => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
          {filteredMaterials.length === 0 ? <p className="card text-navy/70">No published lessons available yet.</p> : (
            <div className="space-y-6">
              {filteredMaterials.map(l => (
                <div key={l.id} className="card space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="text-xs font-bold uppercase text-teal-600">{l.subject} · {l.chapter || 'Chapter 1'}</p>
                      <h3 className="text-xl font-extrabold text-navy">{l.title}</h3>
                      <p className="text-sm text-navy/75 mt-1">{l.visual_summary}</p>
                    </div>
                    {l.video_completed ? (
                      <span className="rounded-full bg-teal-50 text-teal-600 px-3 py-1 text-xs font-bold flex items-center gap-1"><CheckCircle2 size={14} /> Completed</span>
                    ) : (
                      <button type="button" onClick={() => run(() => api(`/school/lessons/${l.id}/complete`, { method: 'POST' }), 'Lesson marked as studied.')} className="btn-outline !py-1.5 !px-3 text-xs">Mark Lesson Watched</button>
                    )}
                  </div>

                  {l.video_url && <CaptionedVideo src={l.video_url} vtt={l.captions_vtt} title={l.title} />}

                  <div className="flex flex-wrap gap-2">
                    {l.notes_url && <a href={l.notes_url} target="_blank" rel="noreferrer" className="btn-outline !py-1.5 !px-3 text-xs"><FileText size={14} /> PDF Notes / Textbook</a>}
                    {l.slides_url && <a href={l.slides_url} target="_blank" rel="noreferrer" className="btn-outline !py-1.5 !px-3 text-xs">Presentation Slides</a>}
                    {l.image_url && <a href={l.image_url} target="_blank" rel="noreferrer" className="btn-outline !py-1.5 !px-3 text-xs">Visual Diagram</a>}
                  </div>

                  {(l.quizzes || []).length > 0 && (
                    <div className="rounded-2xl bg-mist p-4 border border-navy/10 space-y-3">
                      <p className="font-bold text-sm text-navy">Practice Exercise / Visual Quiz ({l.quizzes.length} questions)</p>
                      {l.quizzes.map((q, qi) => (
                        <div key={q.id} className="space-y-1.5">
                          <p className="text-sm font-semibold">{qi + 1}. {q.question}</p>
                          <div className="flex flex-wrap gap-2">
                            {(q.options || []).map((opt, oi) => (
                              <label key={oi} className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 border border-navy/15 text-xs cursor-pointer">
                                <input
                                  type="radio"
                                  name={`quiz-${l.id}-${qi}`}
                                  checked={String(quizAnswers[l.id]?.[qi]) === String(oi)}
                                  onChange={() => setQuizAnswers(prev => ({ ...prev, [l.id]: { ...(prev[l.id] || {}), [qi]: oi } }))}
                                />
                                <span>{opt}</span>
                              </label>
                            ))}
                          </div>
                        </div>
                      ))}
                      <div className="flex items-center gap-3">
                        <button type="button" onClick={() => submitQuiz(l.id, l.quizzes.length)} className="btn-primary !py-1.5 !px-4 text-xs">Submit Practice Quiz</button>
                        {(quizResults[l.id] || l.quiz_score !== null) && (
                          <span className="text-xs font-bold text-teal-600">
                            Score: {quizResults[l.id] ? `${quizResults[l.id].score}/${quizResults[l.id].total}` : `${l.quiz_score}%`}
                          </span>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'assignments' && (
        <div className="space-y-5">
          <h2 className="text-2xl font-bold text-navy">Class Assignments</h2>
          {assignments.length === 0 ? <p className="card text-navy/70">No assignments posted yet.</p> : assignments.map(a => (
            <div key={a.id} className="card space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <span className="text-xs font-bold text-teal-600 uppercase">{a.subject} · Max {a.max_marks} marks</span>
                  <h3 className="text-xl font-extrabold text-navy">{a.title}</h3>
                  <p className="text-sm text-navy/80 mt-1">{a.instructions}</p>
                  {a.deadline && <p className="text-xs text-navy/60 mt-1">Deadline: {new Date(a.deadline).toLocaleString()}</p>}
                </div>
                <StatusBadge status={a.sub_status || 'pending'} />
              </div>

              {a.attachment_url && (
                <button type="button" onClick={() => openAttachment(a.attachment_url)} className="btn-outline !py-1.5 text-xs">Open Educator Attachment</button>
              )}

              {a.sub_status === 'evaluated' ? (
                <div className="rounded-xl bg-teal-50 p-4 border border-teal/20 text-sm space-y-1">
                  <p className="font-bold text-teal-600">Evaluated Marks: {a.marks} / {a.max_marks}</p>
                  <p className="text-navy">Educator Feedback: {a.feedback || 'Well done.'}</p>
                </div>
              ) : (
                <form onSubmit={e => submitAssignment(e, a.id)} className="rounded-xl bg-mist p-4 border border-navy/10 space-y-3">
                  <textarea
                    rows="3"
                    className="input bg-white"
                    placeholder="Type your answer or notes…"
                    value={subTexts[a.id] ?? (a.answer_text || '')}
                    onChange={e => setSubTexts(s => ({ ...s, [a.id]: e.target.value }))}
                  />
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <FileField kind="submission" accept=".pdf,image/*,video/mp4,video/webm" label="Attach PDF / Image / Sign Video" onDone={f => setSubFiles(s => ({ ...s, [a.id]: f }))} />
                      {subFiles[a.id] && <span className="text-xs font-semibold text-teal-600"><Upload size={12} className="inline" /> {subFiles[a.id].filename}</span>}
                    </div>
                    <button className="btn-primary !py-2 text-sm">{a.submission_id ? 'Update Submission' : 'Submit Assignment'}</button>
                  </div>
                </form>
              )}
            </div>
          ))}
        </div>
      )}

      {tab === 'exams' && (
        <div className="space-y-5">
          <h2 className="text-2xl font-bold text-navy">Examinations</h2>
          {activeExam ? (
            <ExamRunner exam={activeExam} onSubmit={submitExam} onCancel={() => setActiveExam(null)} />
          ) : exams.length === 0 ? (
            <p className="card text-navy/70">No examinations scheduled yet.</p>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {exams.map(ex => (
                <div key={ex.id} className="card space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-xs font-bold uppercase text-teal-600">{ex.subject} · {ex.duration_minutes} mins</p>
                      <h3 className="text-xl font-extrabold text-navy">{ex.title}</h3>
                    </div>
                    <StatusBadge status={ex.results_published ? 'published' : (ex.sub_status || 'open')} />
                  </div>
                  {ex.scheduled_at && <p className="text-xs text-navy/65">Scheduled: {new Date(ex.scheduled_at).toLocaleString()}</p>}
                  <p className="text-sm text-navy/75">{ex.instructions || 'Answer all visual and text questions carefully.'}</p>

                  {ex.results_published && ex.submission_id ? (
                    <div className="rounded-xl bg-teal-50 p-3 text-sm">
                      <p className="font-bold text-teal-600">Published Score: {ex.total_marks} / {ex.max_marks}</p>
                      {ex.teacher_remarks && <p className="text-navy mt-0.5">Remarks: {ex.teacher_remarks}</p>}
                    </div>
                  ) : ex.submission_id ? (
                    <p className="text-xs font-semibold text-lavender-600">Submitted · Awaiting educator evaluation &amp; Admin publication.</p>
                  ) : (
                    <button type="button" onClick={() => setActiveExam(ex)} className="btn-primary !py-2 text-sm"><Play size={14} /> Start Examination ({ex.duration_minutes}m Timer)</button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'attendance' && (
        <div className="space-y-6">
          <div className="card flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-2xl font-bold text-navy">Attendance Tracker</h2>
              <p className="text-sm text-navy/75">Present/late in {attendance.filter(r => r.status === 'present' || r.status === 'late').length} of {attendance.length} recorded sessions.</p>
            </div>
            <div className="text-3xl font-extrabold text-teal-600">{stats.attendance_pct}%</div>
          </div>

          {attendance.some(r => r.status === 'absent') && (
            <div className="rounded-2xl bg-red-50 border border-red-200 p-4 text-sm text-red-800">
              <strong>Visual Absence Notification:</strong> Absences recorded on {attendance.filter(r => r.status === 'absent').map(r => r.session_date).join(', ')}. Review recorded ISL lessons for those dates.
            </div>
          )}

          <div className="card overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b border-navy/10 text-left text-navy/70"><th className="py-2 pr-4">Date</th><th className="py-2 pr-4">Subject</th><th className="py-2 pr-4">Course</th><th className="py-2">Status</th></tr></thead>
              <tbody>
                {attendance.map(r => (
                  <tr key={r.id} className="border-b border-navy/5">
                    <td className="py-2.5 pr-4 font-semibold">{r.session_date}</td>
                    <td className="py-2.5 pr-4">{r.subject}</td>
                    <td className="py-2.5 pr-4 text-navy/70">{r.course_title}</td>
                    <td className="py-2.5"><StatusBadge status={r.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'report' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-2xl font-bold text-navy">Results, Report Card &amp; QR Certificates</h2>
            <button type="button" onClick={downloadReportCard} className="btn-primary !py-2 text-sm"><Download size={15} /> Download Report Card</button>
          </div>

          <div className="card overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b border-navy/10 text-left text-navy/70"><th className="py-2 pr-4">Subject</th><th className="py-2 pr-4">Exams</th><th className="py-2 pr-4">Assignments</th><th className="py-2 pr-4">Overall %</th><th className="py-2 pr-4">Grade</th><th className="py-2">Remark</th></tr></thead>
              <tbody>
                {(report_card || []).map((r, i) => (
                  <tr key={i} className="border-b border-navy/5">
                    <td className="py-3 pr-4 font-bold">{r.subject} <span className="font-normal text-navy/60">({r.course_title})</span></td>
                    <td className="py-3 pr-4">{r.exam_marks}</td>
                    <td className="py-3 pr-4">{r.assignment_marks}</td>
                    <td className="py-3 pr-4 font-bold text-teal-600">{r.percentage !== null ? `${r.percentage}%` : '—'}</td>
                    <td className="py-3 pr-4"><span className="rounded-full bg-lavender px-2.5 py-0.5 font-bold text-lavender-600">{r.grade}</span></td>
                    <td className="py-3 text-xs text-navy/80">{r.remark}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {remarks.length > 0 && (
            <div className="card space-y-2">
              <h3 className="text-lg font-bold text-navy">Educator Academic Remarks</h3>
              {remarks.map(rm => (
                <p key={rm.id} className="text-sm rounded-xl bg-mist p-3"><strong>{rm.teacher_name} ({rm.subject}):</strong> {rm.remark}</p>
              ))}
            </div>
          )}

          <div className="card space-y-4">
            <h3 className="text-lg font-bold text-navy">QR Certificate Wallet</h3>
            {certificates.length === 0 ? <p className="text-sm text-navy/70">No QR certificates issued yet.</p> : (
              <div className="grid gap-4 md:grid-cols-2">
                {certificates.map(c => (
                  <div key={c.id} className="rounded-xl bg-mist p-4 flex items-center gap-4 border border-navy/10">
                    <QrBadge certCode={c.cert_code} size={88} />
                    <div>
                      <p className="font-bold text-navy">{c.course_title}</p>
                      <p className="text-xs font-mono text-navy/70">{c.cert_code} · {c.status.toUpperCase()}</p>
                      <Link to={`/verify/${c.cert_code}`} className="underline text-xs font-semibold text-teal-600">Verify QR</Link>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'communication' && (
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="card space-y-4">
            <h2 className="text-xl font-bold text-navy">School &amp; Class Communication</h2>
            <form onSubmit={sendMessage} className="space-y-3 rounded-xl bg-mist p-4 border border-navy/10">
              <label className="block text-sm font-semibold">Subject / Class Channel
                <select name="course_id" className="input bg-white mt-1">
                  <option value="">School Office / All My Educators</option>
                  {courses.map(c => <option key={c.id} value={c.id}>{c.subject} ({c.teacher_name || 'Faculty'})</option>)}
                </select>
              </label>
              <textarea name="body" required rows="2" className="input bg-white" placeholder="Write a message to your educator or school office…" />
              <button className="btn-primary !py-2 text-sm">Send Text Message</button>
            </form>
            <div className="space-y-2 max-h-72 overflow-y-auto">
              {messages.map(m => (
                <div key={m.id} className="rounded-xl bg-mist p-3 text-sm">
                  <p className="font-bold text-navy">{m.sender_name} <span className="text-xs font-normal text-navy/60">({m.sender_role})</span></p>
                  <p className="text-navy/85 mt-0.5">{m.body}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="card space-y-4">
            <h2 className="text-xl font-bold text-navy">Guardian &amp; Notice Board</h2>
            <div className="rounded-xl bg-lavender/35 p-4 text-sm space-y-1">
              <p className="font-bold text-navy">Registered Parent / Guardian</p>
              <p>Name: {profile.parent_name || 'Not set'}</p>
              <p>Contact: {profile.parent_contact || 'Not set'}</p>
            </div>
            <ul className="space-y-2.5">
              {announcements.map(a => (
                <li key={a.id} className="rounded-xl bg-mist p-3 text-sm">
                  <p className="font-bold text-navy">{a.title}</p>
                  <p className="text-navy/80 mt-0.5">{a.body}</p>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {tab === 'profile' && (
        <div className="grid gap-6 lg:grid-cols-2 items-start">
          <form onSubmit={saveProfile} className="card space-y-4">
            <h2 className="text-xl font-bold text-navy flex items-center gap-2"><UserCheck className="text-teal" /> Personal, Guardian &amp; Accessibility Profile</h2>
            <label className="block"><span className="text-sm font-semibold block mb-1">Full Name</span><input name="full_name" defaultValue={profile.full_name} required className="input" /></label>
            <label className="block"><span className="text-sm font-semibold block mb-1">Phone Number</span><input name="phone" defaultValue={profile.phone || ''} className="input" /></label>
            <label className="block"><span className="text-sm font-semibold block mb-1">Residential Address</span><input name="address" defaultValue={profile.address || ''} className="input" /></label>
            <label className="block"><span className="text-sm font-semibold block mb-1">Parent / Guardian Name</span><input name="parent_name" defaultValue={profile.parent_name || ''} className="input" /></label>
            <label className="block"><span className="text-sm font-semibold block mb-1">Guardian Contact</span><input name="parent_contact" defaultValue={profile.parent_contact || ''} className="input" /></label>
            <label className="block"><span className="text-sm font-semibold block mb-1">Preferred Sign Language</span><input name="preferred_sign_language" defaultValue={profile.preferred_sign_language || 'Indian Sign Language (ISL)'} className="input" /></label>
            <label className="block"><span className="text-sm font-semibold block mb-1">Accessibility Preferences</span><input name="accessibility_prefs" defaultValue={Array.isArray(profile.accessibility_prefs) ? profile.accessibility_prefs.join(', ') : (profile.accessibility_prefs || '')} className="input" /></label>
            <label className="flex items-center gap-2 text-sm font-medium">
              <input type="checkbox" checked={notifPref} onChange={e => setNotifPref(e.target.checked)} className="h-4 w-4 accent-teal" />
              Receive visual notifications for live classes, assignments, and results
            </label>
            <button className="btn-primary">Save Profile Settings</button>
          </form>

          <div className="space-y-6">
            <div className="card space-y-3">
              <h3 className="text-lg font-bold text-navy">Profile Photograph</h3>
              <FileField kind="avatar" accept="image/png,image/jpeg,image/webp" label="Upload New Photo" onDone={() => { refreshUser(); load() }} />
            </div>

            <form onSubmit={changePassword} className="card space-y-3">
              <h3 className="text-lg font-bold text-navy">Change Password</h3>
              <input name="current_password" type="password" required className="input" placeholder="Current password" />
              <input name="new_password" type="password" minLength={8} required className="input" placeholder="New password (min 8 chars)" />
              <div className="flex gap-3">
                <button className="btn-primary">Update Password</button>
                <button type="button" onClick={logout} className="btn-outline">Log out</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
