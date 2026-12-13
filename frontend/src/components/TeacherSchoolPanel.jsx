import { useEffect, useState } from 'react'
import { CheckCircle2, PlusCircle, ShieldAlert, Video } from 'lucide-react'
import { api } from '../api.js'

export default function TeacherSchoolPanel() {
  const [data, setData] = useState(null)
  const [liveUrl, setLiveUrl] = useState('')
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')

  const load = () => {
    api('/teacher/school')
      .then(d => {
        setData(d)
        setLiveUrl(d?.profile?.live_class_url || '')
      })
      .catch(e => setErr(e.message))
  }

  useEffect(() => { load() }, [])

  const saveLiveLink = async (e) => {
    e.preventDefault()
    setMsg('')
    setErr('')
    try {
      await api('/teacher/live-link', { method: 'PUT', body: { live_class_url: liveUrl || null } })
      setMsg('Live class link saved.')
      load()
    } catch (x) {
      setErr(x.message)
    }
  }

  const uploadLesson = async (e) => {
    e.preventDefault()
    setMsg('')
    setErr('')
    const f = Object.fromEntries(new FormData(e.target))
    const quizzes = f.quiz_question ? [{
      question: f.quiz_question,
      visual_cue: f.quiz_cue || null,
      options: [f.opt0, f.opt1, f.opt2, f.opt3],
      correct_index: Number(f.correct_index || 0),
    }] : []
    try {
      await api('/school/lessons', {
        method: 'POST',
        body: {
          course_id: f.course_id,
          title: f.title,
          order_index: Number(f.order_index || 1),
          video_url: f.video_url || '/sample-videos/isl-math.webm',
          captions_vtt: f.captions_vtt || '/sample-videos/isl-math.vtt',
          visual_summary: f.visual_summary,
          quizzes,
        },
      })
      e.target.reset()
      setMsg('Lesson and visual quiz published to course.')
      load()
    } catch (x) {
      setErr(x.message)
    }
  }

  if (!data) return <p>{err || 'Loading school controls…'}</p>

  const approved = Boolean(data.profile?.school_approved)

  return (
    <div className="mt-10 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-2xl font-bold text-navy">ISL Online School (Class 1–10)</h2>
        {approved ? (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-teal-50 text-teal-600 px-3 py-1 text-xs font-bold">
            <CheckCircle2 size={15} /> Approved Teacher On-Chain
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-lavender text-lavender-600 px-3 py-1 text-xs font-bold">
            <ShieldAlert size={15} /> Pending Admin School Approval
          </span>
        )}
      </div>

      {msg && <p role="status" className="rounded-xl bg-teal-50 text-teal-600 p-3 font-semibold text-sm">{msg}</p>}
      {err && <p role="alert" className="rounded-xl bg-red-50 text-red-700 p-3 text-sm">{err}</p>}

      <form onSubmit={saveLiveLink} className="card flex flex-wrap gap-3 items-end">
        <label className="flex-1 min-w-[240px]">
          <span className="font-semibold text-sm flex items-center gap-1.5 mb-1"><Video size={16} className="text-teal" /> Live ISL Class Link</span>
          <input value={liveUrl} onChange={e => setLiveUrl(e.target.value)} type="url" className="input" placeholder="https://meet.jit.si/..." />
        </label>
        <button className="btn-primary">Save Live Link</button>
      </form>

      {approved && data.courses?.length > 0 && (
        <form onSubmit={uploadLesson} className="card grid gap-4 md:grid-cols-2">
          <h3 className="md:col-span-2 font-bold text-lg flex items-center gap-2"><PlusCircle size={18} className="text-teal" /> Upload Captioned ISL Lesson &amp; Visual Quiz</h3>
          <label className="block">
            <span className="font-semibold text-sm block mb-1">Course</span>
            <select name="course_id" className="input" required>
              {data.courses.map(c => <option key={c.id} value={c.id}>Class {c.grade} {c.subject}: {c.title}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="font-semibold text-sm block mb-1">Lesson title</span>
            <input name="title" required minLength={3} className="input" placeholder="e.g. Linear Inequalities Visual Guide" />
          </label>
          <label className="block">
            <span className="font-semibold text-sm block mb-1">Sign-language video URL</span>
            <input name="video_url" defaultValue="/sample-videos/isl-math.webm" className="input" />
          </label>
          <label className="block">
            <span className="font-semibold text-sm block mb-1">Captions (.vtt) URL</span>
            <input name="captions_vtt" defaultValue="/sample-videos/isl-math.vtt" className="input" />
          </label>
          <label className="block md:col-span-2">
            <span className="font-semibold text-sm block mb-1">Visual summary (accessible text notes)</span>
            <textarea name="visual_summary" required minLength={5} rows="2" className="input" />
          </label>
          <label className="block md:col-span-2">
            <span className="font-semibold text-sm block mb-1">Quiz question (optional)</span>
            <input name="quiz_question" className="input" placeholder="Visual check-in question" />
          </label>
          <label className="block md:col-span-2">
            <span className="font-semibold text-sm block mb-1">Visual cue / diagram note</span>
            <input name="quiz_cue" className="input" placeholder="e.g. Scale diagram [x + 3] = [7]" />
          </label>
          {['Option A', 'Option B', 'Option C', 'Option D'].map((lbl, idx) => (
            <label key={lbl} className="block">
              <span className="font-semibold text-sm block mb-1">{lbl}</span>
              <input name={`opt${idx}`} className="input" />
            </label>
          ))}
          <label className="block">
            <span className="font-semibold text-sm block mb-1">Correct option</span>
            <select name="correct_index" className="input">
              <option value="0">Option A</option><option value="1">Option B</option><option value="2">Option C</option><option value="3">Option D</option>
            </select>
          </label>
          <div className="md:col-span-2"><button className="btn-primary">Upload Lesson</button></div>
        </form>
      )}

      <div className="card">
        <h3 className="font-bold text-lg mb-3">Student Progress View</h3>
        {!data.student_progress?.length ? (
          <p className="text-navy/70 text-sm">No student lesson progress recorded in your courses yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead>
                <tr className="border-b border-navy/10 text-navy/60">
                  <th className="py-2 pr-3">Student</th><th className="py-2 pr-3">Course</th><th className="py-2 pr-3">Lesson</th><th className="py-2 pr-3">Quiz</th>
                </tr>
              </thead>
              <tbody>
                {data.student_progress.map((r, i) => (
                  <tr key={i} className="border-b border-navy/5">
                    <td className="py-2 pr-3 font-semibold">{r.student_name}</td>
                    <td className="py-2 pr-3">{r.course_title}</td>
                    <td className="py-2 pr-3">{r.lesson_title}</td>
                    <td className="py-2 pr-3">{r.quiz_score !== null ? `${r.quiz_score}% (${r.quiz_passed ? 'Passed' : 'Retry'})` : (r.video_completed ? 'Video watched' : 'Started')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
