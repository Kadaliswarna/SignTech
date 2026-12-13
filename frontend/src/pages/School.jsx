import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Award, BookOpen, Calculator, CheckCircle2, ExternalLink, FlaskConical, QrCode, Sparkles, Video } from 'lucide-react'
import { api } from '../api.js'
import { useAuth } from '../auth.jsx'
import CaptionedVideo from '../components/CaptionedVideo.jsx'
import QrBadge from '../components/QrBadge.jsx'
import { DEMO_COURSES } from '../data/demoSchool.js'

export default function School() {
  const { user } = useAuth()
  const [courses, setCourses] = useState(null)
  const [grade, setGrade] = useState('')
  const [subject, setSubject] = useState('')
  const [activeCourse, setActiveCourse] = useState(null)
  const [answers, setAnswers] = useState({})
  const [wallet, setWallet] = useState(null)
  const [notice, setNotice] = useState('')
  const [err, setErr] = useState('')
  const [offlineDemo, setOfflineDemo] = useState(false)

  const loadCourses = (g = grade, s = subject) => {
    const p = new URLSearchParams()
    if (g) p.append('grade', g)
    if (s) p.append('subject', s)
    api('/school/courses?' + p)
      .then(rows => {
        setOfflineDemo(false)
        setCourses(rows)
        if (rows.length && !activeCourse) openCourse(rows[0].id)
      })
      .catch(() => {
        setOfflineDemo(true)
        const filtered = DEMO_COURSES.filter(c => (!g || String(c.grade) === String(g)) && (!s || c.subject === s))
        setCourses(filtered)
        if (filtered.length) setActiveCourse(filtered[0])
      })
  }

  const openCourse = (id) => {
    setErr('')
    setNotice('')
    api(`/school/courses/${id}`)
      .then(c => { setActiveCourse(c); setAnswers({}) })
      .catch(() => {
        const local = DEMO_COURSES.find(c => c.id === id)
        if (local) { setActiveCourse(local); setAnswers({}) }
      })
  }

  useEffect(() => {
    loadCourses('', '')
  }, [])

  useEffect(() => {
    if (user?.role === 'student') {
      api('/school/certificates/mine').then(setWallet).catch(() => {})
    }
  }, [user])

  const markVideoDone = async (lessonId) => {
    setErr('')
    if (offlineDemo || user?.role !== 'student') {
      setNotice('Video lesson completed! Log in as a student with a live database to save progress permanently.')
      return
    }
    try {
      await api(`/school/lessons/${lessonId}/complete`, { method: 'POST' })
      setNotice('Visual notification: Lesson marked completed and saved!')
      openCourse(activeCourse.id)
    } catch (e) {
      setErr(e.message)
    }
  }

  const submitQuiz = async (lesson) => {
    setErr('')
    setNotice('')
    const qs = lesson.quizzes || []
    const picked = qs.map((_, idx) => answers[`${lesson.id}:${idx}`])
    if (picked.some(v => v === undefined)) {
      setErr('Please choose an answer for every visual question.')
      return
    }
    if (offlineDemo || user?.role !== 'student') {
      const correct = qs.filter((q, idx) => q.correct_index === picked[idx]).length
      const score = Math.round((correct / qs.length) * 100)
      setNotice(`Quiz preview score: ${score}% (${correct}/${qs.length}). Log in as a student with the backend connected to save progress.`)
      return
    }
    try {
      const res = await api(`/school/lessons/${lesson.id}/quiz`, { method: 'POST', body: { answers: picked } })
      setNotice(`Quiz submitted! Score: ${res.score}% (${res.correct}/${res.total}) — ${res.passed ? 'Passed!' : 'Try again for 60%+.'}`)
      openCourse(activeCourse.id)
    } catch (e) {
      setErr(e.message)
    }
  }

  const lessons = activeCourse?.lessons || []
  const passedCount = lessons.filter(l => l.progress?.quiz_passed).length
  const pct = lessons.length ? Math.round((passedCount / lessons.length) * 100) : 0

  return (
    <section className="mx-auto max-w-7xl px-5 py-12 space-y-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-semibold text-teal-600 flex items-center gap-1.5">
            <BookOpen size={16} /> SignTeach ISL Online School · Class 1–10
          </p>
          <h1 className="text-4xl font-extrabold text-navy mt-1">Maths &amp; Science in Indian Sign Language</h1>
          <p className="mt-2 text-navy/75 max-w-2xl">
            Captioned sign-language lessons, visual quizzes, live progress tracking, and QR-verified certificates. No audio-only content.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to="/verify" className="btn-outline !py-2.5 !px-4 text-sm"><QrCode size={17} /> Verify Certificate</Link>
          <Link to="/sponsor" className="btn-primary !py-2.5 !px-4 text-sm"><Sparkles size={17} /> Sponsor Scholarship</Link>
        </div>
      </div>

      {offlineDemo && (
        <p role="status" className="rounded-2xl border border-lavender bg-lavender/45 px-4 py-3 text-sm text-navy">
          <strong>Demo Preview Mode:</strong> Showing sample Class 1–10 Maths &amp; Science courses locally because the backend API is not connected yet.
        </p>
      )}

      {notice && (
        <div role="status" className="rounded-2xl border border-teal/30 bg-teal-50 px-5 py-4 text-navy flex items-center gap-3 font-semibold">
          <CheckCircle2 className="text-teal shrink-0" size={22} />
          <span>{notice}</span>
        </div>
      )}
      {err && <p role="alert" className="rounded-2xl bg-red-50 border border-red-200 text-red-800 px-5 py-3 font-semibold">{err}</p>}

      {/* Icon-based filters */}
      <div className="card space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-bold text-sm text-navy mr-1">Class:</span>
          {[['', 'All Classes'], ...[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(n => [String(n), `Class ${n}`])].map(([val, label]) => (
            <button
              key={label}
              type="button"
              onClick={() => { setGrade(val); loadCourses(val, subject) }}
              className={`!py-2 !px-3.5 text-sm ${grade === val ? 'btn-primary' : 'btn-outline'}`}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-navy/10">
          <span className="font-bold text-sm text-navy mr-1">Subject:</span>
          {[
            ['', 'All Subjects', BookOpen],
            ['Maths', 'Maths', Calculator],
            ['Science', 'Science', FlaskConical],
          ].map(([val, label, Icon]) => (
            <button
              key={label}
              type="button"
              onClick={() => { setSubject(val); loadCourses(grade, val) }}
              className={`!py-2 !px-4 text-sm ${subject === val ? 'btn-primary' : 'btn-outline'}`}
            >
              <Icon size={16} /> {label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-8 lg:grid-cols-12">
        {/* Course list */}
        <aside className="lg:col-span-4 space-y-3">
          <h2 className="text-xl font-bold text-navy">Courses</h2>
          {!courses ? <p>Loading courses…</p> : courses.length === 0 ? <p className="card">No courses match.</p> : (
            <ul className="space-y-3">
              {courses.map(c => {
                const selected = activeCourse?.id === c.id
                return (
                  <li key={c.id}>
                    <button
                      type="button"
                      onClick={() => openCourse(c.id)}
                      className={`w-full text-left card transition !p-4 ${selected ? 'border-2 border-teal bg-teal-50/40' : 'hover:border-navy/30'}`}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs font-bold mb-1">
                        <span className="rounded-full bg-lavender px-2.5 py-0.5 text-lavender-600">Class {c.grade} · {c.subject}</span>
                        <span className="text-navy/60">{c.lesson_count ?? (c.lessons?.length || 1)} lesson(s)</span>
                      </div>
                      <p className="font-bold text-navy">{c.title}</p>
                      <p className="text-xs text-navy/70 mt-1">{c.teacher_name || 'SignTeach Faculty'}</p>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </aside>

        {/* Active Course, Lessons & Quizzes */}
        <div className="lg:col-span-8 space-y-6">
          {!activeCourse ? (
            <p className="card">Select a course to start learning.</p>
          ) : (
            <>
              <div className="card">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <span className="rounded-full bg-teal-50 text-teal-600 px-3 py-1 text-xs font-bold">
                      Class {activeCourse.grade} · {activeCourse.subject}
                    </span>
                    <h2 className="text-2xl font-extrabold text-navy mt-2">{activeCourse.title}</h2>
                    <p className="text-navy/75 mt-1">{activeCourse.description}</p>
                  </div>
                  {activeCourse.live_class_url && (
                    <a
                      href={activeCourse.live_class_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn-primary !py-2.5 !px-4 text-sm shrink-0"
                    >
                      <Video size={17} /> Join Live ISL Class <ExternalLink size={15} />
                    </a>
                  )}
                </div>

                {user?.role === 'student' && (
                  <div className="mt-5 pt-4 border-t border-navy/10">
                    <div className="flex items-center justify-between text-sm font-semibold mb-1.5">
                      <span>Course Progress Tracker</span>
                      <span className="text-teal-600">{passedCount}/{lessons.length} lessons passed ({pct}%)</span>
                    </div>
                    <div className="h-3 rounded-full bg-mist overflow-hidden border border-navy/10">
                      <div className="h-full bg-teal transition-all" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                )}
              </div>

              {lessons.map(lesson => (
                <div key={lesson.id} className="card space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-xl font-extrabold text-navy">{lesson.order_index}. {lesson.title}</h3>
                    {lesson.progress && (
                      <span className={`rounded-full px-3 py-1 text-xs font-bold ${lesson.progress.quiz_passed ? 'bg-teal-50 text-teal-600' : 'bg-lavender text-lavender-600'}`}>
                        {lesson.progress.quiz_passed ? `Passed (${lesson.progress.quiz_score}%)` : lesson.progress.video_completed ? 'Video Watched' : 'In Progress'}
                      </span>
                    )}
                  </div>

                  <CaptionedVideo
                    videoUrl={lesson.video_url}
                    captionsVtt={lesson.captions_vtt}
                    title={lesson.title}
                    onCompleted={() => markVideoDone(lesson.id)}
                  />

                  <div className="rounded-xl bg-lavender/40 border border-lavender p-4">
                    <p className="font-bold text-sm text-navy mb-1">Visual Concept Summary</p>
                    <p className="text-sm text-navy/85">{lesson.visual_summary}</p>
                  </div>

                  {(lesson.quizzes || []).length > 0 && (
                    <div className="border-t border-navy/10 pt-5 space-y-4">
                      <h4 className="text-lg font-bold text-navy">Visual Check-In Quiz</h4>
                      {lesson.quizzes.map((q, idx) => (
                        <fieldset key={q.id} className="rounded-xl bg-mist p-4 border border-navy/10">
                          <legend className="font-bold text-navy px-1">{idx + 1}. {q.question}</legend>
                          {q.visual_cue && (
                            <p className="text-xs font-mono bg-white rounded-lg p-2.5 my-2 border border-navy/10 text-navy/85">
                              Visual Cue: {q.visual_cue}
                            </p>
                          )}
                          <div className="grid gap-2 sm:grid-cols-2 mt-3">
                            {(q.options || []).map((opt, optIdx) => {
                              const picked = answers[`${lesson.id}:${idx}`] === optIdx
                              return (
                                <label
                                  key={optIdx}
                                  className={`flex items-center gap-3 rounded-xl border-2 p-3 cursor-pointer font-medium transition ${picked ? 'border-teal bg-teal-50' : 'border-navy/10 bg-white hover:border-navy/30'}`}
                                >
                                  <input
                                    type="radio"
                                    name={`q-${lesson.id}-${idx}`}
                                    checked={picked}
                                    onChange={() => setAnswers(a => ({ ...a, [`${lesson.id}:${idx}`]: optIdx }))}
                                    className="h-5 w-5 accent-teal"
                                  />
                                  <span>{opt}</span>
                                </label>
                              )
                            })}
                          </div>
                        </fieldset>
                      ))}
                      <button type="button" onClick={() => submitQuiz(lesson)} className="btn-primary !py-3 !px-6 text-base">
                        Submit Visual Quiz
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </>
          )}
        </div>
      </div>

      {/* Student Certificate Wallet */}
      {user?.role === 'student' && (
        <div className="card">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <h2 className="text-2xl font-extrabold text-navy flex items-center gap-2">
              <Award className="text-teal" /> My Certificate Wallet
            </h2>
            {wallet?.scholarship && (
              <span className="rounded-full bg-teal-50 text-teal-600 px-4 py-1.5 text-sm font-bold">
                Milestone Scholarship Released: {wallet.scholarship.amount_eth} test ETH
              </span>
            )}
          </div>
          {!wallet || wallet.certificates.length === 0 ? (
            <p className="text-navy/70">Complete a course and quiz to receive an admin-issued QR certificate.</p>
          ) : (
            <ul className="grid gap-5 md:grid-cols-2">
              {wallet.certificates.map(c => (
                <li key={c.id} className="rounded-2xl border border-navy/10 bg-mist p-4 flex flex-wrap items-center gap-4">
                  <QrBadge certCode={c.cert_code} size={112} />
                  <div className="min-w-0 flex-1 space-y-1">
                    <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-bold uppercase ${c.status === 'active' ? 'bg-teal-50 text-teal-600' : 'bg-red-100 text-red-700'}`}>
                      {c.status}
                    </span>
                    <p className="font-bold text-navy">{c.course_title}</p>
                    <p className="text-xs font-mono text-navy/70">Code: {c.cert_code}</p>
                    <Link to={`/verify/${c.cert_code}`} className="btn-outline !py-1.5 !px-3 text-xs mt-2">
                      Open Public QR Verification
                    </Link>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  )
}
