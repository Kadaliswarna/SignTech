import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Bell,
  BookOpen,
  Calendar,
  ClipboardCheck,
  Edit3,
  GraduationCap,
  LayoutDashboard,
  MessageSquare,
  Plus,
  Send,
  Timer,
  Trash2,
  UserCheck,
  Users,
  Video,
} from 'lucide-react'
import { api, openAttachment } from '../api.js'
import ProfileEditor from './ProfileEditor.jsx'
import EducatorFiles from './EducatorFiles.jsx'
import FileField from './FileField.jsx'

const RECRUIT_STEPS = [
  ['submitted', 'Submitted'],
  ['under_review', 'Under Review'],
  ['interview_scheduled', 'Interview Scheduled'],
  ['selected', 'Selected'],
  ['appointed', 'Appointed'],
  ['active', 'Active'],
]

const TABS = [
  ['overview', 'Dashboard', LayoutDashboard],
  ['classes', 'My Classes', GraduationCap],
  ['lessons', 'Lessons', BookOpen],
  ['assignments', 'Assignments', ClipboardCheck],
  ['exams', 'Examinations', Timer],
  ['students', 'Students & Attendance', Users],
  ['communication', 'Communication', MessageSquare],
  ['profile', 'My Profile', UserCheck],
]

function StatusBadge({ status }) {
  const s = (status || '').toLowerCase()
  const cls =
    s === 'active' || s === 'appointed' || s === 'published' || s === 'evaluated' || s === 'present'
      ? 'bg-teal-50 text-teal-600'
      : s === 'rejected' || s === 'inactive' || s === 'absent'
        ? 'bg-red-50 text-red-700'
        : 'bg-lavender text-lavender-600'
  return <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold capitalize ${cls}`}>{String(status || '').replace(/_/g, ' ')}</span>
}

export default function EducatorPortal() {
  const [tab, setTab] = useState('overview')
  const [portal, setPortal] = useState(null)
  const [full, setFull] = useState(null)
  const [assignAttachment, setAssignAttachment] = useState(null)
  const [lessonFile, setLessonFile] = useState(null)
  const [editingLesson, setEditingLesson] = useState(null)
  const [quizRows, setQuizRows] = useState([{ question: '', options: ['', '', '', ''], correct_index: 0 }])
  const [examQuestions, setExamQuestions] = useState([
    { q_type: 'mcq', prompt: '', options: ['', '', '', ''], correct_index: 0, max_marks: 5, image_url: '' },
  ])
  const [evalDrafts, setEvalDrafts] = useState({})
  const [examDrafts, setExamDrafts] = useState({})
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')

  const load = async () => {
    try {
      const [p, f] = await Promise.all([api('/educator/portal'), api('/teacher/portal-full')])
      setPortal(p)
      setFull(f)
    } catch (e) {
      setErr(e.message)
    }
  }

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

  const saveLesson = async (e, publishStatus) => {
    e.preventDefault()
    const f = Object.fromEntries(new FormData(e.target))
    const q0 = quizRows[0]
    const cleanOpts = q0.options.map(o => o.trim()).filter(Boolean)

    const payload = {
      course_id: f.course_id,
      chapter: f.chapter || 'Chapter 1',
      title: f.title,
      order_index: Number(f.order_index) || 1,
      video_url: lessonFile ? `file-id:${lessonFile.id}` : (f.video_url || '/sample-videos/isl-math.webm'),
      captions_vtt: f.captions_vtt || '/sample-videos/isl-math.vtt',
      visual_summary: f.visual_summary,
      notes_url: f.notes_url || null,
      slides_url: f.slides_url || null,
      image_url: f.image_url || null,
      status: publishStatus,
      quiz_question: !editingLesson && q0.question.trim().length >= 5 && cleanOpts.length >= 2 ? q0.question.trim() : null,
      quiz_cue: 'Watch the ISL explanation closely.',
      quiz_options: cleanOpts,
      quiz_correct_index: Number(q0.correct_index) || 0,
    }
    const ok = await run(
      () => editingLesson
        ? api(`/teacher/lessons/${editingLesson.id}`, { method: 'PUT', body: payload })
        : api('/teacher/lessons', { method: 'POST', body: payload }),
      editingLesson ? 'Lesson updated.' : `Lesson ${publishStatus === 'published' ? 'published' : 'saved as draft'}.`,
    )
    if (ok) {
      e.target.reset()
      setEditingLesson(null)
      setLessonFile(null)
    }
  }

  const toggleLessonPublish = async (l) => {
    await run(
      () => api(`/teacher/lessons/${l.id}`, {
        method: 'PUT',
        body: {
          course_id: l.course_id,
          chapter: l.chapter || 'Chapter 1',
          title: l.title,
          order_index: l.order_index || 1,
          video_url: l.video_url || '/sample-videos/isl-math.webm',
          captions_vtt: l.captions_vtt || '/sample-videos/isl-math.vtt',
          notes_url: l.notes_url || null,
          slides_url: l.slides_url || null,
          image_url: l.image_url || null,
          visual_summary: l.visual_summary || l.title,
          status: l.status === 'published' ? 'draft' : 'published',
        },
      }),
      'Lesson status updated.',
    )
  }

  const createAssignment = async (e) => {
    e.preventDefault()
    const f = Object.fromEntries(new FormData(e.target))
    const ok = await run(
      () => api('/teacher/assignments', {
        method: 'POST',
        body: {
          course_id: f.course_id,
          title: f.title,
          instructions: f.instructions,
          deadline: f.deadline ? new Date(f.deadline).toISOString() : null,
          max_marks: Number(f.max_marks) || 20,
          attachment_url: assignAttachment ? `file-id:${assignAttachment.id}` : (f.attachment_url || null),
        },
      }),
      'Assignment published to enrolled students.',
    )
    if (ok) {
      e.target.reset()
      setAssignAttachment(null)
    }
  }

  const createExam = async (e) => {
    e.preventDefault()
    const f = Object.fromEntries(new FormData(e.target))
    const cleanQuestions = examQuestions
      .filter(q => q.prompt.trim().length >= 3)
      .map(q => ({
        q_type: q.q_type,
        prompt: q.prompt.trim(),
        image_url: q.image_url?.trim() || null,
        options: q.q_type === 'mcq' ? q.options.map(o => o.trim()).filter(Boolean) : [],
        correct_index: q.q_type === 'mcq' ? (Number(q.correct_index) || 0) : null,
        max_marks: Number(q.max_marks) || 5,
      }))
    if (cleanQuestions.length === 0) {
      setErr('Add at least one exam question.')
      return
    }
    const ok = await run(
      () => api('/teacher/exams', {
        method: 'POST',
        body: {
          course_id: f.course_id,
          title: f.title,
          instructions: f.instructions || null,
          scheduled_at: f.scheduled_at ? new Date(f.scheduled_at).toISOString() : null,
          duration_minutes: Number(f.duration_minutes) || 30,
          questions: cleanQuestions,
        },
      }),
      'Examination created and scheduled.',
    )
    if (ok) {
      e.target.reset()
      setExamQuestions([{ q_type: 'mcq', prompt: '', options: ['', '', '', ''], correct_index: 0, max_marks: 5, image_url: '' }])
    }
  }

  const markAttendance = async (e) => {
    e.preventDefault()
    const f = Object.fromEntries(new FormData(e.target))
    await run(
      () => api('/school/attendance', {
        method: 'POST',
        body: {
          course_id: f.course_id,
          student_id: f.student_id,
          session_date: f.session_date,
          status: f.status,
        },
      }),
      'Attendance recorded.',
    )
  }

  const addRemark = async (e) => {
    e.preventDefault()
    const f = Object.fromEntries(new FormData(e.target))
    const ok = await run(
      () => api('/teacher/remarks', {
        method: 'POST',
        body: { student_id: f.student_id, course_id: f.course_id, remark: f.remark },
      }),
      'Academic remark saved to student record.',
    )
    if (ok) e.target.reset()
  }

  const postAnnouncement = async (e) => {
    e.preventDefault()
    const f = Object.fromEntries(new FormData(e.target))
    const ok = await run(
      () => api('/school/announcements', {
        method: 'POST',
        body: { course_id: f.course_id, title: f.title, body: f.body, target_role: 'student' },
      }),
      'Class announcement published.',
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

  const changePassword = async (e) => {
    e.preventDefault()
    const f = Object.fromEntries(new FormData(e.target))
    const ok = await run(
      () => api('/auth/change-password', {
        method: 'POST',
        body: { current_password: f.current_password, new_password: f.new_password },
      }),
      'Password updated.',
    )
    if (ok) e.target.reset()
  }

  if (!portal || !full) return <p className="py-10">{err || 'Loading Educator Portal…'}</p>

  const { profile, profile_completion, standards, files } = portal
  const recStatus = full.profile?.recruitment_status || 'submitted'
  const canTeach = Boolean(full.is_appointed)
  const { assigned_sections = [], courses, timetable, students, lessons, assignment_submissions, exam_submissions, attendance, announcements, messages } = full

  // Recruitment Gate
  if (!canTeach) {
    return (
      <div className="space-y-8">
        <div className="card bg-gradient-to-r from-lavender/40 via-white to-teal-50/50 flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-sm font-bold text-teal-600">SignTeach Faculty Recruitment</p>
            <h1 className="text-3xl font-extrabold text-navy">Welcome, {profile.full_name}</h1>
            <p className="text-sm text-navy/75 mt-1">
              Complete your educator profile, upload qualifications, resume, and ISL introduction video. Teaching tools unlock once Admin appoints you.
            </p>
          </div>
          <StatusBadge status={recStatus} />
        </div>

        {msg && <p role="status" className="rounded-xl bg-teal-50 border border-teal/20 text-teal-600 p-3 font-semibold text-sm">{msg}</p>}
        {err && <p role="alert" className="rounded-xl bg-red-50 border border-red-200 text-red-700 p-3 text-sm">{err}</p>}

        <div className="card">
          <h2 className="text-xl font-bold text-navy mb-4">Recruitment Progress Tracker</h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
            {RECRUIT_STEPS.map(([k, label], idx) => {
              const cur = RECRUIT_STEPS.findIndex(([sk]) => sk === recStatus)
              const active = k === recStatus
              const passed = cur >= idx && recStatus !== 'rejected'
              return (
                <div key={k} className={`rounded-xl p-3 border text-center text-xs font-bold ${active ? 'border-teal bg-teal-50 text-teal-600' : passed ? 'border-teal/30 bg-mist text-navy' : 'border-navy/10 text-navy/50'}`}>
                  {idx + 1}. {label}
                </div>
              )
            })}
          </div>
          {full.profile?.recruitment_notes && (
            <p className="mt-4 rounded-xl bg-lavender/40 p-3 text-sm text-navy"><strong>Admin Note:</strong> {full.profile.recruitment_notes}</p>
          )}
        </div>

        <ProfileEditor onSaved={load} />
        <EducatorFiles files={files} onChanged={load} />
      </div>
    )
  }

  const pendingAssignCount = assignment_submissions.filter(s => s.status !== 'evaluated').length
  const pendingExamCount = exam_submissions.filter(s => s.status !== 'evaluated').length

  // Enforce Section 6: Admin assigns classes and subjects before teaching access is granted
  if (courses.length === 0) {
    return (
      <div className="space-y-8">
        <div className="card bg-gradient-to-r from-lavender/40 via-white to-teal-50/50 flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-sm font-bold text-teal-600">SignTeach Faculty Account Active</p>
            <h1 className="text-3xl font-extrabold text-navy">Welcome, {profile.full_name}</h1>
            <p className="text-sm text-navy/75 mt-1">
              Your account is activated! Teaching tools (Lessons, Live ISL Classroom, Assignments &amp; Exams) unlock as soon as SignTeach Admin assigns your classes and subjects.
            </p>
          </div>
          <StatusBadge status={recStatus} />
        </div>
        <ProfileEditor onSaved={load} />
        <EducatorFiles files={files} onChanged={load} />
      </div>
    )
  }

  return (
    <div className="space-y-8">
      <div className="card bg-gradient-to-r from-lavender/40 via-white to-teal-50/50 flex flex-wrap items-center justify-between gap-6">
        <div className="flex items-center gap-4">
          {profile.avatar_url ? (
            <img src={profile.avatar_url} alt={profile.full_name} className="h-16 w-16 rounded-full object-cover border-2 border-teal shrink-0" />
          ) : (
            <div className="h-16 w-16 rounded-full bg-lavender grid place-items-center font-extrabold text-2xl text-lavender-600 shrink-0">{profile.full_name[0]}</div>
          )}
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold uppercase tracking-wide text-teal-600">SignTeach Educator Portal</span>
              <StatusBadge status={recStatus} />
            </div>
            <h1 className="text-3xl font-extrabold text-navy">Welcome, {profile.full_name}</h1>
            <p className="text-sm text-navy/75 mt-0.5">{profile.headline || 'Appointed SignTeach Deaf Educator · ISL Classroom Faculty'}</p>
          </div>
        </div>

        <div className="min-w-[240px] flex-1 max-w-xs bg-white/90 rounded-2xl p-4 border border-navy/10">
          <div className="flex items-center justify-between text-sm font-bold mb-1.5">
            <span>Profile Completion</span>
            <span className="text-teal-600">{profile_completion.percent}%</span>
          </div>
          <div className="h-2.5 rounded-full bg-mist overflow-hidden border border-navy/10">
            <div className="h-full bg-teal transition-all" style={{ width: `${profile_completion.percent}%` }} />
          </div>
        </div>
      </div>

      <nav aria-label="Educator Portal sections" className="flex flex-wrap gap-2 border-b border-navy/10 pb-3">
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

      {tab === 'overview' && (
        <div className="space-y-8">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="card"><p className="text-sm text-navy/70">Assigned Sections</p><p className="text-3xl font-extrabold text-navy mt-1">{assigned_sections.length || courses.length}</p></div>
            <div className="card"><p className="text-sm text-navy/70">Enrolled Students</p><p className="text-3xl font-extrabold text-navy mt-1">{students.length}</p></div>
            <div className="card"><p className="text-sm text-navy/70">Published Lessons</p><p className="text-3xl font-extrabold text-teal-600 mt-1">{lessons.filter(l => l.status === 'published').length}</p></div>
            <div className="card"><p className="text-sm text-navy/70">Pending Evaluations</p><p className="text-3xl font-extrabold text-lavender-600 mt-1">{pendingAssignCount + pendingExamCount}</p></div>
          </div>

          {assigned_sections.length > 0 && (
            <div className="space-y-3">
              <h2 className="text-xl font-bold text-navy">My Assigned Sections &amp; Separate Student Lists</h2>
              <div className="grid gap-4 md:grid-cols-2">
                {assigned_sections.map(sec => (
                  <div key={sec.id} className="card border-t-4 border-t-teal space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <h3 className="text-lg font-extrabold text-navy">Class {sec.grade} – Section {sec.section}</h3>
                        <p className="text-xs text-navy/70">Students: <strong>{sec.enrolled_count} / {sec.max_capacity}</strong> · Available Seats: {sec.available_seats}</p>
                      </div>
                      {sec.courses[0] && (
                        <Link to={`/classroom/course-${sec.courses[0].id}`} className="btn-primary !py-1.5 !px-3 text-xs"><Video size={14} /> Live Class</Link>
                      )}
                    </div>
                    {sec.students.length === 0 ? (
                      <p className="text-xs text-navy/60">No students allocated to Section {sec.section} yet.</p>
                    ) : (
                      <ul className="space-y-1.5 text-xs">
                        {sec.students.map(st => (
                          <li key={st.id} className="rounded-lg bg-mist px-3 py-2 flex items-center justify-between">
                            <span className="font-bold text-navy">{st.full_name}</span>
                            <span className="text-teal-600 font-semibold">Attendance: {st.attendance_pct ?? 100}%</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="grid gap-6 lg:grid-cols-2">
            <div className="card space-y-3">
              <h2 className="text-xl font-bold text-navy flex items-center gap-2"><Calendar className="text-teal" /> Weekly Teaching Timetable</h2>
              {timetable.length === 0 ? <p className="text-sm text-navy/70">Admin has not added timetable slots for your courses yet.</p> : (
                <ul className="space-y-2.5">
                  {timetable.map(t => (
                    <li key={t.id} className="rounded-xl bg-mist p-3 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-bold text-sm">{t.day_of_week} · {t.start_time}–{t.end_time}</p>
                        <p className="text-xs text-navy/75">Class {t.grade}-{t.section || 'A'} · {t.subject}</p>
                      </div>
                      <Link to={`/classroom/course-${t.course_id}`} className="btn-primary !py-1.5 !px-3 text-xs"><Video size={14} /> Start Live ISL Class</Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="card space-y-3">
              <h2 className="text-xl font-bold text-navy flex items-center gap-2"><Bell className="text-teal" /> Recent Student Submissions</h2>
              {assignment_submissions.length === 0 && exam_submissions.length === 0 ? (
                <p className="text-sm text-navy/70">No pending student submissions.</p>
              ) : (
                <ul className="space-y-2 text-sm">
                  {assignment_submissions.slice(0, 4).map(s => (
                    <li key={s.id} className="rounded-xl bg-mist p-3 flex items-center justify-between gap-2">
                      <span><strong>{s.student_name}</strong> · {s.assignment_title}</span>
                      <StatusBadge status={s.status} />
                    </li>
                  ))}
                  {exam_submissions.slice(0, 3).map(s => (
                    <li key={s.id} className="rounded-xl bg-mist p-3 flex items-center justify-between gap-2">
                      <span><strong>{s.student_name}</strong> · {s.exam_title}</span>
                      <StatusBadge status={s.status} />
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <div className="card">
            <h2 className="text-lg font-bold text-navy mb-3">School Standards Coverage (Classes 1–10)</h2>
            <div className="grid grid-cols-5 sm:grid-cols-10 gap-2">
              {(standards || []).map(st => (
                <div key={st.grade} className={`rounded-xl p-2 text-center border text-xs ${st.my_courses > 0 ? 'border-teal bg-teal-50 text-teal-600 font-bold' : 'border-navy/10 text-navy/60'}`}>
                  <p>Cls {st.grade}</p>
                  <p>{st.my_courses} cls</p>
                </div>
              ))}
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
                <p className="text-xs font-semibold text-navy/70">Lessons: {lessons.filter(l => l.course_id === c.id).length} · Students in Class: {students.filter(s => s.grade === c.grade).length}</p>
                <div className="flex flex-wrap gap-2">
                  <Link to={`/classroom/course-${c.id}`} className="btn-primary !py-2 text-sm"><Video size={15} /> Launch Live ISL Classroom</Link>
                  <button type="button" onClick={() => setTab('lessons')} className="btn-outline !py-2 text-sm">Manage Lessons</button>
                </div>
              </div>
            ))}
          </div>

          {courses.length > 0 && (
            <form onSubmit={postAnnouncement} className="card space-y-3">
              <h2 className="text-xl font-bold text-navy">Publish Class Announcement</h2>
              <div className="grid gap-3 md:grid-cols-2">
                <label className="block"><span className="text-sm font-semibold block mb-1">Target Class</span>
                  <select name="course_id" required className="input">
                    {courses.map(c => <option key={c.id} value={c.id}>Class {c.grade}-{c.section || 'A'} · {c.subject}</option>)}
                  </select>
                </label>
                <label className="block"><span className="text-sm font-semibold block mb-1">Announcement Title</span><input name="title" required minLength={3} className="input" placeholder="e.g. Tomorrow's Lab Demo & Quiz" /></label>
              </div>
              <textarea name="body" required rows="2" className="input" placeholder="Announcement message for enrolled students…" />
              <button className="btn-primary">Publish Announcement</button>
            </form>
          )}
        </div>
      )}

      {tab === 'lessons' && (
        <div className="grid gap-6 lg:grid-cols-5 items-start">
          <form onSubmit={e => saveLesson(e, 'published')} className="card lg:col-span-2 space-y-3">
            <h2 className="text-xl font-bold text-navy flex items-center gap-2"><Plus className="text-teal" /> {editingLesson ? 'Edit Lesson' : 'Create ISL Lesson'}</h2>
            <label className="block"><span className="text-sm font-semibold block mb-1">Assigned Class</span>
              <select name="course_id" required defaultValue={editingLesson?.course_id || courses[0]?.id} className="input">
                {courses.map(c => <option key={c.id} value={c.id}>Class {c.grade}-{c.section || 'A'} · {c.subject}</option>)}
              </select>
            </label>
            <div className="grid gap-3 grid-cols-2">
              <label className="block"><span className="text-sm font-semibold block mb-1">Chapter</span><input name="chapter" defaultValue={editingLesson?.chapter || 'Chapter 1'} className="input" /></label>
              <label className="block"><span className="text-sm font-semibold block mb-1">Order</span><input name="order_index" type="number" min="1" defaultValue={editingLesson?.order_index || 1} className="input" /></label>
            </div>
            <label className="block"><span className="text-sm font-semibold block mb-1">Lesson Title</span><input name="title" required defaultValue={editingLesson?.title || ''} className="input" /></label>
            <label className="block"><span className="text-sm font-semibold block mb-1">Description / Visual Summary</span><textarea name="visual_summary" required minLength={5} rows="2" defaultValue={editingLesson?.visual_summary || ''} className="input" /></label>
            <label className="block"><span className="text-sm font-semibold block mb-1">ISL Video URL</span><input name="video_url" defaultValue={editingLesson?.video_url || '/sample-videos/isl-math.webm'} className="input" /></label>
            <FileField kind="lesson" accept=".pdf,image/*,video/mp4,video/webm" label="Or Upload Video / PDF / Slides" onDone={f => setLessonFile(f)} />
            {lessonFile && <p className="text-xs text-teal-600 font-semibold">Attached: {lessonFile.filename}</p>}
            <label className="block"><span className="text-sm font-semibold block mb-1">PDF Notes URL</span><input name="notes_url" defaultValue={editingLesson?.notes_url || ''} className="input" placeholder="https://…" /></label>
            <label className="block"><span className="text-sm font-semibold block mb-1">Presentation / Slides URL</span><input name="slides_url" defaultValue={editingLesson?.slides_url || ''} className="input" placeholder="https://…" /></label>
            <label className="block"><span className="text-sm font-semibold block mb-1">Diagram / Image URL</span><input name="image_url" defaultValue={editingLesson?.image_url || ''} className="input" placeholder="https://…" /></label>

            {!editingLesson && (
              <div className="rounded-xl bg-mist p-3 space-y-2 border border-navy/10">
                <p className="text-xs font-bold text-navy">Optional Practice Quiz Question</p>
                <input className="input bg-white text-sm" placeholder="Practice question…" value={quizRows[0].question} onChange={e => setQuizRows([{ ...quizRows[0], question: e.target.value }])} />
                <div className="grid grid-cols-2 gap-2">
                  {[0, 1, 2, 3].map(oi => (
                    <input key={oi} className="input bg-white text-xs" placeholder={`Option ${oi + 1}`} value={quizRows[0].options[oi]} onChange={e => { const opts = [...quizRows[0].options]; opts[oi] = e.target.value; setQuizRows([{ ...quizRows[0], options: opts }]) }} />
                  ))}
                </div>
                <select className="input bg-white text-xs" value={quizRows[0].correct_index} onChange={e => setQuizRows([{ ...quizRows[0], correct_index: Number(e.target.value) }])}>
                  {[0, 1, 2, 3].map(oi => <option key={oi} value={oi}>Correct Option #{oi + 1}</option>)}
                </select>
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              <button className="btn-primary !py-2 text-sm">{editingLesson ? 'Save & Publish' : 'Publish Lesson'}</button>
              <button type="button" onClick={e => saveLesson({ preventDefault: () => {}, target: e.target.form }, 'draft')} className="btn-outline !py-2 text-sm">Save Draft</button>
              {editingLesson && <button type="button" onClick={() => setEditingLesson(null)} className="btn-outline !py-2 text-sm">Cancel</button>}
            </div>
          </form>

          <div className="lg:col-span-3 space-y-3">
            <h2 className="text-xl font-bold text-navy">My Published &amp; Draft Lessons ({lessons.length})</h2>
            {lessons.map(l => (
              <div key={l.id} className="card flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-teal-600">{l.subject} · Class {l.grade} · {l.chapter}</span>
                    <StatusBadge status={l.status} />
                  </div>
                  <h3 className="font-bold text-navy mt-1">{l.title}</h3>
                  <p className="text-xs text-navy/75 mt-1">{l.visual_summary}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={() => setEditingLesson(l)} className="btn-outline !py-1.5 !px-3 text-xs"><Edit3 size={13} /> Edit</button>
                  <button type="button" onClick={() => toggleLessonPublish(l)} className="btn-outline !py-1.5 !px-3 text-xs">
                    {l.status === 'published' ? 'Unpublish' : 'Publish'}
                  </button>
                  <button type="button" onClick={() => run(() => api(`/teacher/lessons/${l.id}`, { method: 'DELETE' }), 'Lesson deleted.')} className="btn-outline !py-1.5 !px-3 text-xs text-red-700">
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'assignments' && (
        <div className="grid gap-6 lg:grid-cols-5 items-start">
          <form onSubmit={createAssignment} className="card lg:col-span-2 space-y-3">
            <h2 className="text-xl font-bold text-navy">Create Assignment</h2>
            <label className="block"><span className="text-sm font-semibold block mb-1">Course</span>
              <select name="course_id" required className="input">{courses.map(c => <option key={c.id} value={c.id}>Class {c.grade}-{c.section || 'A'} · {c.subject}</option>)}</select>
            </label>
            <label className="block"><span className="text-sm font-semibold block mb-1">Assignment Title</span><input name="title" required minLength={3} className="input" /></label>
            <label className="block"><span className="text-sm font-semibold block mb-1">Instructions</span><textarea name="instructions" required minLength={5} rows="3" className="input" /></label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block"><span className="text-sm font-semibold block mb-1">Deadline</span><input name="deadline" type="datetime-local" className="input" /></label>
              <label className="block"><span className="text-sm font-semibold block mb-1">Max Marks</span><input name="max_marks" type="number" defaultValue="20" className="input" /></label>
            </div>
            <FileField kind="assignment" accept=".pdf,image/*,video/mp4,video/webm" label="Attach Worksheet / Diagram" onDone={f => setAssignAttachment(f)} />
            {assignAttachment && <p className="text-xs font-semibold text-teal-600">{assignAttachment.filename}</p>}
            <button className="btn-primary w-full">Publish Assignment</button>
          </form>

          <div className="lg:col-span-3 space-y-4">
            <h2 className="text-xl font-bold text-navy">Student Submissions &amp; Evaluation ({assignment_submissions.length})</h2>
            {assignment_submissions.length === 0 ? <p className="card text-navy/70">No assignment submissions yet.</p> : assignment_submissions.map(s => (
              <div key={s.id} className="card space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="font-bold text-navy">{s.student_name} · <span className="text-teal-600">{s.assignment_title}</span></p>
                    <p className="text-xs text-navy/65">{s.subject} · Max {s.max_marks} marks</p>
                  </div>
                  <StatusBadge status={s.status} />
                </div>
                {s.answer_text && <p className="rounded-xl bg-mist p-3 text-sm">{s.answer_text}</p>}
                {s.file_url && <button type="button" onClick={() => openAttachment(s.file_url)} className="btn-outline !py-1.5 text-xs">Open Student File</button>}
                <div className="grid gap-2 sm:grid-cols-4 items-center">
                  <input
                    type="number"
                    min="0"
                    max={s.max_marks}
                    placeholder="Marks"
                    className="input text-sm"
                    value={evalDrafts[s.id]?.marks ?? (s.marks ?? 0)}
                    onChange={e => setEvalDrafts(d => ({ ...d, [s.id]: { ...d[s.id], marks: e.target.value } }))}
                  />
                  <input
                    placeholder="Feedback remarks…"
                    className="input text-sm sm:col-span-2"
                    value={evalDrafts[s.id]?.feedback ?? (s.feedback ?? '')}
                    onChange={e => setEvalDrafts(d => ({ ...d, [s.id]: { ...d[s.id], feedback: e.target.value } }))}
                  />
                  <button
                    type="button"
                    onClick={() => run(() => api(`/teacher/assignment-submissions/${s.id}/evaluate`, {
                      method: 'PATCH',
                      body: { marks: Number(evalDrafts[s.id]?.marks ?? s.marks ?? 0), feedback: (evalDrafts[s.id]?.feedback ?? s.feedback ?? '').trim() || 'Reviewed' },
                    }), 'Assignment evaluated.')}
                    className="btn-primary !py-2 text-xs"
                  >
                    Save Marks
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'exams' && (
        <div className="grid gap-6 lg:grid-cols-5 items-start">
          <form onSubmit={createExam} className="card lg:col-span-2 space-y-3">
            <h2 className="text-xl font-bold text-navy">Create Examination</h2>
            <label className="block"><span className="text-sm font-semibold block mb-1">Course</span>
              <select name="course_id" required className="input">{courses.map(c => <option key={c.id} value={c.id}>Class {c.grade}-{c.section || 'A'} · {c.subject}</option>)}</select>
            </label>
            <label className="block"><span className="text-sm font-semibold block mb-1">Exam Title</span><input name="title" required className="input" placeholder="e.g. Unit Test 2: Optics" /></label>
            <label className="block"><span className="text-sm font-semibold block mb-1">Instructions</span><textarea name="instructions" rows="2" className="input" /></label>
            <div className="grid grid-cols-2 gap-2">
              <label className="block"><span className="text-xs font-semibold block mb-1">Schedule Time</span><input name="scheduled_at" type="datetime-local" className="input text-xs" /></label>
              <label className="block"><span className="text-xs font-semibold block mb-1">Duration (Mins)</span><input name="duration_minutes" type="number" defaultValue="30" className="input text-xs" /></label>
            </div>

            <div className="space-y-3 border-t border-navy/10 pt-3">
              <div className="flex items-center justify-between">
                <span className="text-sm font-bold text-navy">Questions ({examQuestions.length})</span>
                <button type="button" onClick={() => setExamQuestions(qs => [...qs, { q_type: 'mcq', prompt: '', options: ['', '', '', ''], correct_index: 0, max_marks: 5, image_url: '' }])} className="text-xs font-bold text-teal-600">+ Add Question</button>
              </div>
              {examQuestions.map((q, idx) => (
                <div key={idx} className="rounded-xl bg-mist p-3 space-y-2 border border-navy/10 text-xs">
                  <div className="flex gap-2">
                    <select className="input bg-white !py-1.5 text-xs" value={q.q_type} onChange={e => setExamQuestions(qs => qs.map((x, i) => i === idx ? { ...x, q_type: e.target.value } : x))}>
                      <option value="mcq">Multiple Choice</option>
                      <option value="text">Text Answer</option>
                      <option value="image">Image-Based</option>
                    </select>
                    <input type="number" className="input bg-white !py-1.5 !w-20 text-xs" value={q.max_marks} onChange={e => setExamQuestions(qs => qs.map((x, i) => i === idx ? { ...x, max_marks: e.target.value } : x))} placeholder="Marks" />
                  </div>
                  <input className="input bg-white !py-1.5 text-xs" placeholder={`Question ${idx + 1} prompt`} value={q.prompt} onChange={e => setExamQuestions(qs => qs.map((x, i) => i === idx ? { ...x, prompt: e.target.value } : x))} />
                  {q.q_type === 'image' && (
                    <input className="input bg-white !py-1.5 text-xs" placeholder="Diagram Image URL" value={q.image_url} onChange={e => setExamQuestions(qs => qs.map((x, i) => i === idx ? { ...x, image_url: e.target.value } : x))} />
                  )}
                  {q.q_type === 'mcq' && (
                    <div className="grid grid-cols-2 gap-1.5">
                      {q.options.map((opt, oi) => (
                        <input key={oi} className="input bg-white !py-1 text-xs" placeholder={`Opt ${oi + 1}`} value={opt} onChange={e => setExamQuestions(qs => qs.map((x, i) => i === idx ? { ...x, options: x.options.map((o, j) => j === oi ? e.target.value : o) } : x))} />
                      ))}
                      <select className="input bg-white !py-1 text-xs col-span-2" value={q.correct_index} onChange={e => setExamQuestions(qs => qs.map((x, i) => i === idx ? { ...x, correct_index: Number(e.target.value) } : x))}>
                        {[0, 1, 2, 3].map(oi => <option key={oi} value={oi}>Correct: Option #{oi + 1}</option>)}
                      </select>
                    </div>
                  )}
                </div>
              ))}
            </div>
            <button className="btn-primary w-full">Schedule Examination</button>
          </form>

          <div className="lg:col-span-3 space-y-4">
            <h2 className="text-xl font-bold text-navy">Exam Submissions to Evaluate ({exam_submissions.length})</h2>
            {exam_submissions.length === 0 ? <p className="card text-navy/70">No exam submissions yet.</p> : exam_submissions.map(s => (
              <div key={s.id} className="card space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="font-bold text-navy">{s.student_name} · <span className="text-teal-600">{s.exam_title}</span></p>
                    <p className="text-xs text-navy/65">Max {s.max_marks} marks</p>
                  </div>
                  <StatusBadge status={s.status} />
                </div>
                <pre className="rounded-xl bg-mist p-3 text-xs overflow-x-auto">{JSON.stringify(s.answers || [], null, 2)}</pre>
                <div className="grid gap-2 sm:grid-cols-4 items-center">
                  <input
                    type="number"
                    min="0"
                    max={s.max_marks}
                    className="input text-sm"
                    placeholder="Marks"
                    value={examDrafts[s.id]?.marks ?? (s.total_marks ?? 0)}
                    onChange={e => setExamDrafts(d => ({ ...d, [s.id]: { ...d[s.id], marks: e.target.value } }))}
                  />
                  <input
                    className="input text-sm sm:col-span-2"
                    placeholder="Evaluation remarks…"
                    value={examDrafts[s.id]?.remarks ?? (s.teacher_remarks ?? '')}
                    onChange={e => setExamDrafts(d => ({ ...d, [s.id]: { ...d[s.id], remarks: e.target.value } }))}
                  />
                  <button
                    type="button"
                    onClick={() => run(() => api(`/teacher/exam-submissions/${s.id}/evaluate`, {
                      method: 'PATCH',
                      body: { total_marks: Number(examDrafts[s.id]?.marks ?? s.total_marks ?? 0), teacher_remarks: (examDrafts[s.id]?.remarks ?? s.teacher_remarks ?? '').trim() || 'Evaluated' },
                    }), 'Exam submission evaluated.')}
                    className="btn-primary !py-2 text-xs"
                  >
                    Evaluate
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'students' && (
        <div className="grid gap-6 lg:grid-cols-2 items-start">
          <div className="space-y-6">
            <form onSubmit={markAttendance} className="card space-y-3">
              <h2 className="text-xl font-bold text-navy">Record Class Attendance</h2>
              <select name="course_id" required className="input">{courses.map(c => <option key={c.id} value={c.id}>Class {c.grade}-{c.section || 'A'} · {c.subject}</option>)}</select>
              <select name="student_id" required className="input">{students.map(st => <option key={st.id} value={st.id}>{st.full_name} (Class {st.grade}-{st.section})</option>)}</select>
              <div className="grid grid-cols-2 gap-3">
                <input name="session_date" type="date" required defaultValue={new Date().toISOString().slice(0, 10)} className="input" />
                <select name="status" className="input"><option value="present">Present</option><option value="absent">Absent</option><option value="late">Late</option></select>
              </div>
              <button className="btn-primary">Save Attendance</button>
            </form>

            <form onSubmit={addRemark} className="card space-y-3">
              <h2 className="text-xl font-bold text-navy">Add Student Academic Remark</h2>
              <select name="student_id" required className="input">{students.map(st => <option key={st.id} value={st.id}>{st.full_name}</option>)}</select>
              <select name="course_id" required className="input">{courses.map(c => <option key={c.id} value={c.id}>Class {c.grade}-{c.section || 'A'} · {c.subject}</option>)}</select>
              <textarea name="remark" required rows="2" className="input" placeholder="e.g. Strong grasp of ISL science terminology and diagrams." />
              <button className="btn-outline">Save Remark</button>
            </form>
          </div>

          <div className="card space-y-4">
            <h2 className="text-xl font-bold text-navy">Assigned Students by Section ({students.length})</h2>
            {assigned_sections.length > 0 ? assigned_sections.map(sec => (
              <div key={sec.id} className="rounded-xl border border-navy/10 p-3 space-y-2">
                <p className="text-sm font-extrabold text-teal-600">Class {sec.grade} – Section {sec.section} ({sec.enrolled_count}/{sec.max_capacity} students)</p>
                {sec.students.length === 0 ? <p className="text-xs text-navy/60">No students in this section.</p> : sec.students.map(st => (
                  <div key={st.id} className="rounded-xl bg-mist p-3 text-sm space-y-1">
                    <div className="flex items-center justify-between">
                      <p className="font-bold text-navy">{st.full_name}</p>
                      <span className="text-xs font-bold text-teal-600">Att: {st.attendance_pct ?? 100}%</span>
                    </div>
                    <p className="text-xs text-navy/70">Sign Lang: {st.preferred_sign_language} · Guardian: {st.parent_name} ({st.parent_contact})</p>
                  </div>
                ))}
              </div>
            )) : students.map(st => (
              <div key={st.id} className="rounded-xl bg-mist p-3.5 text-sm space-y-1">
                <div className="flex items-center justify-between">
                  <p className="font-bold text-navy">{st.full_name}</p>
                  <span className="text-xs font-bold text-teal-600">Class {st.grade} · Sec {st.section || 'A'} · Att: {st.attendance_pct ?? '—'}%</span>
                </div>
                <p className="text-xs text-navy/70">Sign Lang: {st.preferred_sign_language} · Guardian: {st.parent_name} ({st.parent_contact})</p>
              </div>
            ))}
            <h3 className="text-sm font-bold text-navy pt-3">Recent Attendance Records</h3>
            <ul className="space-y-1.5 text-xs">
              {attendance.slice(0, 8).map(a => (
                <li key={a.id} className="flex items-center justify-between rounded-lg bg-mist px-3 py-2">
                  <span>{a.session_date} · <strong>{a.student_name}</strong> ({a.subject})</span>
                  <StatusBadge status={a.status} />
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {tab === 'communication' && (
        <div className="grid gap-6 lg:grid-cols-2">
          <form onSubmit={sendMessage} className="card space-y-3">
            <h2 className="text-xl font-bold text-navy flex items-center gap-2"><Send className="text-teal" size={18} /> Message Students / Classes</h2>
            <select name="course_id" className="input">
              <option value="">School-wide / General</option>
              {courses.map(c => <option key={c.id} value={c.id}>Class {c.grade}-{c.section || 'A'} · {c.subject}</option>)}
            </select>
            <select name="recipient_id" className="input">
              <option value="">All Students in Channel</option>
              {students.map(st => <option key={st.id} value={st.id}>{st.full_name}</option>)}
            </select>
            <textarea name="body" required rows="3" className="input" placeholder="Send clear text notes or live classroom updates…" />
            <button className="btn-primary">Send Message</button>
          </form>

          <div className="card space-y-3">
            <h2 className="text-xl font-bold text-navy">Recent Messages &amp; Announcements</h2>
            <div className="space-y-2 max-h-80 overflow-y-auto">
              {messages.map(m => (
                <div key={m.id} className="rounded-xl bg-mist p-3 text-sm">
                  <p className="font-bold text-navy">{m.sender_name} <span className="text-xs font-normal text-navy/60">({m.sender_role})</span></p>
                  <p className="text-navy/85">{m.body}</p>
                </div>
              ))}
              {announcements.map(a => (
                <div key={a.id} className="rounded-xl bg-lavender/30 p-3 text-sm">
                  <p className="font-bold text-navy">{a.title}</p>
                  <p className="text-navy/80">{a.body}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === 'profile' && (
        <div className="space-y-8">
          <ProfileEditor onSaved={load} />
          <EducatorFiles files={files} onChanged={load} />
          <form onSubmit={changePassword} className="card max-w-md space-y-3">
            <h3 className="text-lg font-bold text-navy">Change Account Password</h3>
            <input name="current_password" type="password" required className="input" placeholder="Current password" />
            <input name="new_password" type="password" minLength={8} required className="input" placeholder="New password (min 8 chars)" />
            <button className="btn-primary">Update Password</button>
          </form>
        </div>
      )}
    </div>
  )
}
