import { useState } from 'react'
import { Link } from 'react-router-dom'
import { CheckCircle2, FileCheck2, GraduationCap, Search, Upload } from 'lucide-react'
import { api, uploadPublicFile } from '../api.js'
import { csv } from '../components/statuses.js'

const PIPELINE = [
  ['submitted', 'Submitted'],
  ['under_review', 'Under Review'],
  ['interview_scheduled', 'Interview Scheduled'],
  ['selected', 'Selected'],
  ['appointed', 'Appointed'],
  ['active', 'Active'],
]

export default function ApplyEducator() {
  const [certs, setCerts] = useState([])
  const [resume, setResume] = useState(null)
  const [introVid, setIntroVid] = useState(null)
  const [busyUp, setBusyUp] = useState('')
  const [submitted, setSubmitted] = useState(null)
  const [trackEmail, setTrackEmail] = useState('')
  const [tracked, setTracked] = useState(null)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  const handleUpload = async (e, kind) => {
    const file = e.target.files[0]
    e.target.value = ''
    if (!file) return
    setBusyUp(kind)
    setErr('')
    try {
      const f = await uploadPublicFile(file, kind)
      if (kind === 'certificate') setCerts(c => [...c, f])
      else if (kind === 'resume') setResume(f)
      else if (kind === 'intro_video') setIntroVid(f)
    } catch (x) {
      setErr(x.message)
    } finally {
      setBusyUp('')
    }
  }

  const submitApp = async (e) => {
    e.preventDefault()
    setErr('')
    setBusy(true)
    const f = Object.fromEntries(new FormData(e.target))
    try {
      const res = await api('/public/educator-applications', {
        method: 'POST',
        body: {
          full_name: f.full_name,
          email: f.email.trim(),
          phone: f.phone || null,
          dob: f.dob || null,
          location: f.location || null,
          qualifications: csv(f.qualifications),
          experience_years: Number(f.experience_years) || 0,
          subjects: csv(f.subjects),
          sign_language: f.sign_language || 'Indian Sign Language (ISL)',
          isl_level: f.isl_level || 'Native / Fluent',
          spoken_languages: csv(f.spoken_languages),
          previous_experience: f.previous_experience || null,
          certificate_file_ids: certs.map(c => c.id),
          resume_file_id: resume?.id || null,
          intro_video_url: introVid ? `file-id:${introVid.id}` : (f.intro_video_url || null),
        },
      })
      setSubmitted(res)
      setTrackEmail(res.email)
      e.target.reset()
    } catch (x) {
      setErr(x.message)
    } finally {
      setBusy(false)
    }
  }

  const checkStatus = async (e) => {
    e.preventDefault()
    setErr('')
    try {
      const res = await api('/public/educator-applications/track', { method: 'POST', body: { email: trackEmail.trim() } })
      setTracked(res)
    } catch (x) {
      setTracked(null)
      setErr(x.message)
    }
  }

  return (
    <section className="mx-auto max-w-6xl px-5 py-12 space-y-10">
      <div className="card bg-gradient-to-r from-lavender/40 via-white to-teal-50/50">
        <p className="text-sm font-bold text-teal-600">SignTeach Faculty Recruitment</p>
        <h1 className="text-4xl font-extrabold text-navy mt-1">Become a SignTeach Deaf Educator</h1>
        <p className="text-navy/75 mt-2 max-w-3xl">
          Apply here to teach Classes 1–10 in Indian Sign Language (ISL). Applications are reviewed by SignTeach Admin; Educator Portal accounts and activation links are created only after formal appointment.
        </p>
      </div>

      {err && <p role="alert" className="rounded-xl bg-red-50 border border-red-200 text-red-700 p-3 text-sm">{err}</p>}

      {submitted && (
        <div role="status" className="card border-2 border-teal bg-teal-50/60 space-y-2">
          <div className="flex items-center gap-2 text-teal-600 font-extrabold text-lg">
            <CheckCircle2 size={22} /> Educator Application Submitted!
          </div>
          <p className="text-sm text-navy">
            Thank you, <strong>{submitted.full_name}</strong>. Your application for <code className="font-mono">{submitted.email}</code> is now <strong>Under Admin Review</strong>. Once selected &amp; appointed, you will receive an activation invitation to set your password and join the Educator Portal.
          </p>
        </div>
      )}

      <div className="grid gap-8 lg:grid-cols-12 items-start">
        <form onSubmit={submitApp} className="card lg:col-span-7 grid gap-4 sm:grid-cols-2">
          <h2 className="text-2xl font-bold text-navy sm:col-span-2 flex items-center gap-2"><GraduationCap className="text-teal" /> Educator Application Form</h2>
          <label className="block"><span className="text-sm font-semibold block mb-1">Full Name</span><input name="full_name" required minLength={2} className="input" /></label>
          <label className="block"><span className="text-sm font-semibold block mb-1">Email Address</span><input name="email" type="email" required className="input" /></label>
          <label className="block"><span className="text-sm font-semibold block mb-1">Phone Number</span><input name="phone" required className="input" /></label>
          <label className="block"><span className="text-sm font-semibold block mb-1">Date of Birth</span><input name="dob" type="date" className="input" /></label>
          <label className="block"><span className="text-sm font-semibold block mb-1">Location (City, State)</span><input name="location" required className="input" /></label>
          <label className="block"><span className="text-sm font-semibold block mb-1">Teaching Experience (Years)</span><input name="experience_years" type="number" min="0" max="60" defaultValue="2" className="input" /></label>
          <label className="block sm:col-span-2"><span className="text-sm font-semibold block mb-1">Educational Qualifications (comma separated)</span><input name="qualifications" required className="input" placeholder="e.g. M.Sc Mathematics, B.Ed Special Education" /></label>
          <label className="block sm:col-span-2"><span className="text-sm font-semibold block mb-1">Teaching Subjects (comma separated)</span><input name="subjects" required className="input" placeholder="e.g. Mathematics, Science, Indian Sign Language" /></label>
          <label className="block"><span className="text-sm font-semibold block mb-1">ISL Proficiency Level</span>
            <select name="isl_level" className="input">
              <option value="Native / Fluent (Deaf Educator)">Native / Fluent (Deaf Educator)</option>
              <option value="Advanced Certified ISL">Advanced Certified ISL (RCI)</option>
              <option value="Intermediate ISL">Intermediate ISL</option>
            </select>
          </label>
          <label className="block"><span className="text-sm font-semibold block mb-1">Languages Known (comma separated)</span><input name="spoken_languages" defaultValue="ISL, English, Hindi" className="input" /></label>
          <label className="block sm:col-span-2"><span className="text-sm font-semibold block mb-1">Previous Teaching Experience Summary</span><textarea name="previous_experience" rows="2" className="input" placeholder="Describe classes/grades taught and inclusive tools used…" /></label>

          <div className="sm:col-span-2 grid gap-3 sm:grid-cols-3 bg-mist p-4 rounded-xl border border-navy/10">
            <div>
              <p className="text-xs font-bold mb-1.5">Certificates (PDF/Image)</p>
              <label className="btn-outline !py-1.5 !px-3 text-xs cursor-pointer">
                <Upload size={13} /> {busyUp === 'certificate' ? 'Uploading…' : 'Upload Certificate'}
                <input type="file" accept=".pdf,image/*" onChange={e => handleUpload(e, 'certificate')} className="sr-only" />
              </label>
              <p className="text-[11px] text-teal-600 mt-1">{certs.length} attached</p>
            </div>
            <div>
              <p className="text-xs font-bold mb-1.5">Resume / CV (PDF)</p>
              <label className="btn-outline !py-1.5 !px-3 text-xs cursor-pointer">
                <FileCheck2 size={13} /> {busyUp === 'resume' ? 'Uploading…' : 'Upload Resume'}
                <input type="file" accept=".pdf" onChange={e => handleUpload(e, 'resume')} className="sr-only" />
              </label>
              {resume && <p className="text-[11px] text-teal-600 mt-1 truncate">{resume.filename}</p>}
            </div>
            <div>
              <p className="text-xs font-bold mb-1.5">Optional ISL Intro Video</p>
              <label className="btn-outline !py-1.5 !px-3 text-xs cursor-pointer">
                <Upload size={13} /> {busyUp === 'intro_video' ? 'Uploading…' : 'Upload MP4/WebM'}
                <input type="file" accept="video/mp4,video/webm" onChange={e => handleUpload(e, 'intro_video')} className="sr-only" />
              </label>
              {introVid && <p className="text-[11px] text-teal-600 mt-1 truncate">{introVid.filename}</p>}
            </div>
          </div>

          <label className="block sm:col-span-2"><span className="text-xs font-semibold block mb-1">Or Optional ISL Intro Video Link</span><input name="intro_video_url" type="url" className="input" placeholder="https://…" /></label>

          <div className="sm:col-span-2">
            <button className="btn-primary w-full" disabled={busy}>{busy ? 'Submitting Application…' : 'Submit Educator Recruitment Application'}</button>
          </div>
        </form>

        {/* Application Status Tracker & Activation Link */}
        <aside className="lg:col-span-5 space-y-6">
          <form onSubmit={checkStatus} className="card space-y-4">
            <h2 className="text-xl font-bold text-navy flex items-center gap-2"><Search className="text-teal" /> Track Recruitment Status</h2>
            <p className="text-sm text-navy/75">Already applied? Enter your email to inspect review, interview schedule, or appointment status.</p>
            <input type="email" required value={trackEmail} onChange={e => setTrackEmail(e.target.value)} className="input" placeholder="applicant@example.com" />
            <button className="btn-outline w-full">Check Application Status</button>

            {tracked && (
              <div className="rounded-xl bg-mist p-4 border border-navy/10 space-y-3 text-sm">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-navy">{tracked.full_name}</span>
                  <span className="rounded-full bg-lavender px-2.5 py-0.5 text-xs font-bold capitalize text-lavender-600">{tracked.status.replace(/_/g, ' ')}</span>
                </div>
                <div className="grid grid-cols-3 gap-1.5 text-[11px]">
                  {PIPELINE.map(([k, lbl]) => (
                    <div key={k} className={`rounded-lg px-2 py-1 text-center font-bold ${tracked.status === k ? 'bg-teal text-white' : 'bg-white text-navy/60'}`}>{lbl}</div>
                  ))}
                </div>
                {tracked.educator_code && <p><strong>Educator ID:</strong> <code className="font-mono text-teal-600 font-bold">{tracked.educator_code}</code></p>}
                {tracked.interview_at && <p><strong>Interview Scheduled:</strong> {new Date(tracked.interview_at).toLocaleString()}</p>}
                {tracked.interview_notes && <p><strong>Interview Details:</strong> {tracked.interview_notes}</p>}
                {tracked.admin_notes && <p><strong>Admin Note:</strong> {tracked.admin_notes}</p>}
                <p><strong>Qualifications Verified:</strong> {tracked.qualifications_verified ? 'Yes' : 'Pending review'}</p>
                {tracked.status === 'appointed' && (
                  <Link to="/activate-educator" className="btn-primary w-full !py-2 text-xs">Have Activation Token? Activate Account</Link>
                )}
              </div>
            )}
          </form>

          <div className="card bg-lavender/30 border-lavender space-y-2 text-sm">
            <h3 className="font-bold text-navy">Already Appointed &amp; Activated?</h3>
            <p className="text-navy/75">Sign in with your Educator credentials to view your assigned classes and Live ISL Classroom.</p>
            <Link to="/login" className="btn-outline !py-2 text-xs">Educator Login</Link>
          </div>
        </aside>
      </div>
    </section>
  )
}
