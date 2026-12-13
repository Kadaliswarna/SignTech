import { useEffect, useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import {
  Award,
  BookOpen,
  Calendar,
  Coins,
  GraduationCap,
  LayoutDashboard,
  Megaphone,
  ShieldCheck,
  Trash2,
  Users,
  XCircle,
} from 'lucide-react'
import { api, openAttachment, openFile } from '../api.js'
import { useAuth } from '../auth.jsx'
import AdminSectionsPanel from '../components/AdminSectionsPanel.jsx'

const TABS = [
  ['overview', 'Overview', LayoutDashboard],
  ['sections', 'Classes & Sections (1–10)', Calendar],
  ['admissions', 'Student Admissions', GraduationCap],
  ['recruitment', 'Educator Recruitment', Users],
  ['academics', 'Courses & Timetable', BookOpen],
  ['exams_certs', 'Exams & QR Certificates', Award],
]

const ADMISSION_STATUSES = ['under_review', 'documents_required', 'approved', 'enrolled', 'rejected']
const RECRUITMENT_STATUSES = ['under_review', 'interview_scheduled', 'selected', 'appointed', 'active', 'inactive', 'rejected']
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const SUBJECTS = ['Mathematics', 'Science', 'English', 'Indian Sign Language', 'Computer Science', 'Social Studies', 'Biology', 'Physics', 'Chemistry', 'Art']

function StatusBadge({ status }) {
  const s = (status || '').toLowerCase()
  const cls =
    s === 'enrolled' || s === 'active' || s === 'appointed' || s === 'verified'
      ? 'bg-teal-50 text-teal-600'
      : s === 'rejected' || s === 'inactive' || s === 'revoked'
        ? 'bg-red-50 text-red-700'
        : 'bg-lavender text-lavender-600'
  return <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold capitalize ${cls}`}>{String(status || '').replace(/_/g, ' ')}</span>
}

export default function Admin() {
  const { user } = useAuth()
  const [tab, setTab] = useState('overview')
  const [certs, setCerts] = useState([])
  const [school, setSchool] = useState(null)
  const [adminData, setAdminData] = useState(null)
  const [workflow, setWorkflow] = useState(null)
  const [appDrafts, setAppDrafts] = useState({})
  const [edAppDrafts, setEdAppDrafts] = useState({})
  const [admDrafts, setAdmDrafts] = useState({})
  const [recDrafts, setRecDrafts] = useState({})
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')

  const load = async () => {
    try {
      const [c, sc, ad, wf] = await Promise.all([
        api('/admin/certificates'),
        api('/admin/school-overview'),
        api('/admin/portal'),
        api('/admin/admissions-workflow'),
      ])
      setCerts(c)
      setSchool(sc)
      setAdminData(ad)
      setWorkflow(wf)
    } catch (e) {
      setErr(e.message)
    }
  }

  useEffect(() => {
    if (user?.is_admin) load()
  }, [user])

  if (!user?.is_admin) return <Navigate to="/" replace />

  const run = async (fn, note) => {
    setErr('')
    setMsg('')
    try {
      const res = await fn()
      if (note) setMsg(`${note}${res?.tx_hash ? ` (Tx: ${res.tx_hash})` : ''}`)
      await load()
      return res
    } catch (e) {
      setErr(e.message)
      return null
    }
  }

  const createCourse = async (e) => {
    e.preventDefault()
    const f = Object.fromEntries(new FormData(e.target))
    const ok = await run(
      () => api('/admin/courses', {
        method: 'POST',
        body: {
          grade: Number(f.grade),
          section: f.section || 'A',
          subject: f.subject,
          title: f.title,
          description: f.description,
          teacher_id: f.teacher_id || null,
          is_published: true,
        },
      }),
      'Class subject created.',
    )
    if (ok) e.target.reset()
  }

  const reassignCourse = async (c, teacherId) => {
    await run(
      () => api(`/admin/courses/${c.id}`, {
        method: 'PATCH',
        body: {
          grade: c.grade,
          section: c.section || 'A',
          subject: c.subject,
          title: c.title,
          description: c.description || c.title,
          teacher_id: teacherId || null,
          is_published: c.is_published,
        },
      }),
      `Updated educator assignment for ${c.title}.`,
    )
  }

  const addTimetable = async (e) => {
    e.preventDefault()
    const f = Object.fromEntries(new FormData(e.target))
    const ok = await run(
      () => api('/admin/timetable', {
        method: 'POST',
        body: {
          course_id: f.course_id,
          day_of_week: f.day_of_week,
          start_time: f.start_time,
          end_time: f.end_time,
          room_label: f.room_label || 'Live ISL Studio',
        },
      }),
      'Timetable slot added.',
    )
    if (ok) e.target.reset()
  }

  const postSchoolNotice = async (e) => {
    e.preventDefault()
    const f = Object.fromEntries(new FormData(e.target))
    const ok = await run(
      () => api('/school/announcements', { method: 'POST', body: { title: f.title, body: f.body, target_role: 'all' } }),
      'School-wide announcement published.',
    )
    if (ok) e.target.reset()
  }

  const activeTeachers = (adminData?.educators || []).filter(t => ['appointed', 'active'].includes(t.recruitment_status) || t.school_approved)

  return (
    <section className="mx-auto max-w-7xl px-5 py-10 space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-sm font-bold text-teal-600">SignTeach Independent Online School</p>
          <h1 className="text-4xl font-extrabold text-navy">Admin Portal</h1>
          <p className="text-navy/70 mt-1">Manage student admissions, educator recruitment, classes, weekly timetable, exam results, and QR certificates.</p>
        </div>
        {school?.blockchain && (
          <span className={`rounded-full px-4 py-1.5 text-xs font-bold ${school.blockchain.connected ? 'bg-teal-50 text-teal-600' : 'bg-lavender text-lavender-600'}`}>
            {school.blockchain.connected
              ? `Hardhat Chain #${school.blockchain.chainId} · Escrow: ${school.blockchain.poolBalanceEth} ETH`
              : 'Blockchain bridge offline'}
          </span>
        )}
      </div>

      <nav aria-label="Admin Portal sections" className="flex flex-wrap gap-2 border-b border-navy/10 pb-3">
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

      {!adminData || !school ? <p>Loading school data…</p> : (
        <>
          {tab === 'overview' && (
            <div className="space-y-8">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="card"><p className="text-sm text-navy/70">Enrolled Students</p><p className="text-3xl font-extrabold text-teal-600 mt-1">{adminData.stats.enrolled_students} <span className="text-sm font-normal text-navy/60">/ {adminData.stats.total_students}</span></p></div>
                <div className="card"><p className="text-sm text-navy/70">Appointed Educators</p><p className="text-3xl font-extrabold text-navy mt-1">{adminData.stats.appointed_educators} <span className="text-sm font-normal text-navy/60">/ {adminData.stats.total_educators}</span></p></div>
                <div className="card"><p className="text-sm text-navy/70">Active Courses</p><p className="text-3xl font-extrabold text-navy mt-1">{adminData.stats.total_courses}</p></div>
                <div className="card"><p className="text-sm text-navy/70">QR Certificates</p><p className="text-3xl font-extrabold text-lavender-600 mt-1">{adminData.stats.certificates_issued}</p></div>
              </div>

              <form onSubmit={postSchoolNotice} className="card space-y-3">
                <h2 className="text-xl font-bold text-navy flex items-center gap-2"><Megaphone className="text-teal" /> Publish School-Wide Announcement</h2>
                <input name="title" required className="input" placeholder="Announcement headline…" />
                <textarea name="body" required rows="2" className="input" placeholder="Notice visible to all students and appointed educators…" />
                <button className="btn-primary">Broadcast School Notice</button>
              </form>

              {workflow?.inquiries?.length > 0 && (
                <div className="card space-y-3">
                  <h2 className="text-xl font-bold text-navy">Recent Public Contact Inquiries ({workflow.inquiries.length})</h2>
                  {workflow.inquiries.slice(0, 6).map(q => (
                    <div key={q.id} className="rounded-xl bg-mist p-3 text-sm">
                      <p className="font-bold text-navy">{q.subject} · <span className="text-teal-600">{q.name} ({q.email})</span></p>
                      <p className="text-xs text-navy/80 mt-0.5">{q.message}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'sections' && <AdminSectionsPanel onReloadParent={load} />}

          {tab === 'admissions' && (
            <div className="space-y-8">
              <div className="space-y-4">
                <h2 className="text-2xl font-bold text-navy">Admission Applications, Fee Policies &amp; Credential Activation ({workflow?.admission_applications?.length || 0})</h2>
                {(workflow?.admission_applications || []).map(app => {
                  const d = appDrafts[app.id] || {}
                  const st = d.status ?? (app.status === 'submitted' ? 'approved' : app.status)
                  const gr = d.applying_grade ?? app.applying_grade
                  const sec = d.assigned_section ?? (app.assigned_section || 'A')
                  const fee = d.fee_amount ?? app.fee_amount
                  const conc = d.concession_amount ?? app.concession_amount
                  const waiv = d.scholarship_waiver ?? app.scholarship_waiver
                  const note = d.admin_notes ?? (app.admin_notes || '')
                  const policy = d.fee_policy_note ?? (app.fee_policy_note || '')
                  const netPreview = waiv ? 0 : Math.max(0, Number(fee || 0) - Number(conc || 0))
                  const canActivate = (app.payment_status === 'verified' || app.payment_status === 'waived' || app.scholarship_waiver) && !app.credentials_activated

                  return (
                    <div key={app.id} className="card space-y-3 border-l-4 border-l-teal">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-lg font-extrabold text-navy">{app.student_name}</h3>
                            <StatusBadge status={app.status} />
                            <code className="text-xs font-mono text-navy/70">{app.application_id}</code>
                            <span className="text-xs rounded-full bg-mist px-2 py-0.5 font-semibold capitalize">By: {app.submitted_by_role}</span>
                          </div>
                          <p className="text-sm text-navy/75 mt-1">
                            Class {app.applying_grade}-{app.assigned_section} · Guardian: {app.guardian_name || '—'} ({app.guardian_phone || app.guardian_email || '—'}) · Pay: <strong className="uppercase">{app.payment_status}</strong>
                            {app.invoice && ` · Invoice ${app.invoice.invoice_number}: ₹${app.invoice.net_amount}`}
                          </p>
                          {app.credential_delivery_note && (
                            <p className="text-xs font-mono text-teal-600 mt-1">{app.credential_delivery_note}</p>
                          )}
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {(app.documents || []).map(doc => (
                            <button key={doc.id} type="button" onClick={() => openFile(doc.id)} className="btn-outline !py-1 !px-2.5 text-xs">Doc: {doc.filename}</button>
                          ))}
                        </div>
                      </div>

                      <div className="grid gap-2 sm:grid-cols-4 bg-mist p-3 rounded-xl border border-navy/10 text-xs">
                        <label className="block"><span className="font-bold block mb-1">Decision Status</span>
                          <select className="input bg-white text-xs" value={st} onChange={e => setAppDrafts(p => ({ ...p, [app.id]: { ...d, status: e.target.value } }))}>
                            {['under_review', 'documents_required', 'approved', 'rejected', 'payment_pending', 'payment_verified'].map(x => (
                              <option key={x} value={x}>{x.replace(/_/g, ' ')}</option>
                            ))}
                          </select>
                        </label>
                        <label className="block"><span className="font-bold block mb-1">Grade / Class</span>
                          <select className="input bg-white text-xs" value={gr} onChange={e => setAppDrafts(p => ({ ...p, [app.id]: { ...d, applying_grade: Number(e.target.value) } }))}>
                            {[1,2,3,4,5,6,7,8,9,10].map(g => <option key={g} value={g}>Class {g}</option>)}
                          </select>
                        </label>
                        <label className="block"><span className="font-bold block mb-1">Section</span>
                          <select className="input bg-white text-xs" value={sec} onChange={e => setAppDrafts(p => ({ ...p, [app.id]: { ...d, assigned_section: e.target.value } }))}>
                            {['A', 'B', 'C'].map(s => <option key={s} value={s}>Section {s}</option>)}
                          </select>
                        </label>
                        <label className="block"><span className="font-bold block mb-1">Base Fee (₹)</span>
                          <input type="number" className="input bg-white text-xs" value={fee} onChange={e => setAppDrafts(p => ({ ...p, [app.id]: { ...d, fee_amount: Number(e.target.value) } }))} />
                        </label>
                        <label className="block"><span className="font-bold block mb-1">Concession (₹)</span>
                          <input type="number" className="input bg-white text-xs" value={conc} onChange={e => setAppDrafts(p => ({ ...p, [app.id]: { ...d, concession_amount: Number(e.target.value) } }))} />
                        </label>
                        <label className="flex items-center gap-2 font-bold pt-4 cursor-pointer">
                          <input type="checkbox" checked={Boolean(waiv)} onChange={e => setAppDrafts(p => ({ ...p, [app.id]: { ...d, scholarship_waiver: e.target.checked } }))} className="accent-teal h-4 w-4" />
                          Full Scholarship Waiver (Net ₹{netPreview})
                        </label>
                        <input className="input bg-white text-xs" placeholder="Fee policy note…" value={policy} onChange={e => setAppDrafts(p => ({ ...p, [app.id]: { ...d, fee_policy_note: e.target.value } }))} />
                        <input className="input bg-white text-xs" placeholder="Admin review notes…" value={note} onChange={e => setAppDrafts(p => ({ ...p, [app.id]: { ...d, admin_notes: e.target.value } }))} />
                      </div>

                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => run(() => api(`/admin/admission-applications/${app.id}/review`, {
                            method: 'PATCH',
                            body: {
                              status: st,
                              applying_grade: Number(gr),
                              assigned_section: sec,
                              fee_amount: Number(fee),
                              concession_amount: Number(conc),
                              scholarship_waiver: Boolean(waiv),
                              fee_policy_note: policy || null,
                              admin_notes: note || null,
                            },
                          }), `Updated application ${app.application_id} (Net payable ₹${netPreview}).`)}
                          className="btn-outline !py-1.5 text-xs"
                        >
                          Save Review &amp; Issue Fee Invoice
                        </button>

                        {app.invoice && app.invoice.status === 'pending' && (
                          <button
                            type="button"
                            onClick={() => run(() => api(`/admin/admission-applications/${app.id}/verify-payment`, { method: 'POST' }), `Verified payment for ${app.application_id}.`)}
                            className="btn-outline !py-1.5 text-xs"
                          >
                            Verify Payment Manually
                          </button>
                        )}

                        {canActivate && (
                          <button
                            type="button"
                            onClick={async () => {
                              const res = await run(() => api(`/admin/admission-applications/${app.id}/activate`, { method: 'POST' }))
                              if (res) {
                                setMsg(`Enrolled ${app.student_name}! Login: ${res.login_email} | Temp Password: ${res.temporary_password} (dispatched to ${res.delivered_to})`)
                              }
                            }}
                            className="btn-primary !py-1.5 text-xs"
                          >
                            Complete Enrollment &amp; Activate Student Credentials
                          </button>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>

              <div className="space-y-4 pt-4 border-t border-navy/10">
                <h2 className="text-xl font-bold text-navy">Enrolled Student Roster ({adminData.admissions.length})</h2>
              {adminData.admissions.map(s => {
                const draft = admDrafts[s.user_id] || {}
                const stVal = draft.admission_status ?? s.admission_status
                const grVal = draft.applying_grade ?? (s.applying_grade || 8)
                const secVal = draft.section ?? (s.section || 'A')
                const noteVal = draft.admission_notes ?? (s.admission_notes || '')
                return (
                  <div key={s.user_id} className="card space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="text-lg font-extrabold text-navy">{s.full_name}</h3>
                          <StatusBadge status={s.admission_status} />
                          <code className="text-xs font-mono text-navy/70">{s.application_id || 'NO-ID'}</code>
                        </div>
                        <p className="text-sm text-navy/75">{s.email} · {s.phone || 'No phone'} · Applying: Class {s.applying_grade || '—'} · Sign Language: {s.preferred_sign_language}</p>
                        <p className="text-xs text-navy/65 mt-0.5">
                          Guardian: {s.parent_name || '—'} ({s.parent_contact || '—'}) · Previous: {s.previous_school || '—'} · Address: {s.address || s.location || '—'}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {(s.documents || []).map(d => (
                          <button key={d.id} type="button" onClick={() => openFile(d.id)} className="btn-outline !py-1 !px-2.5 text-xs">Doc: {d.filename}</button>
                        ))}
                      </div>
                    </div>

                    <div className="grid gap-2 sm:grid-cols-5 items-center bg-mist p-3 rounded-xl border border-navy/10">
                      <select className="input bg-white text-xs" value={stVal} onChange={e => setAdmDrafts(d => ({ ...d, [s.user_id]: { ...draft, admission_status: e.target.value } }))}>
                        {ADMISSION_STATUSES.map(st => <option key={st} value={st}>{st.replace(/_/g, ' ')}</option>)}
                      </select>
                      <select className="input bg-white text-xs" value={grVal} onChange={e => setAdmDrafts(d => ({ ...d, [s.user_id]: { ...draft, applying_grade: Number(e.target.value) } }))}>
                        {[1,2,3,4,5,6,7,8,9,10].map(g => <option key={g} value={g}>Class {g}</option>)}
                      </select>
                      <select className="input bg-white text-xs" value={secVal} onChange={e => setAdmDrafts(d => ({ ...d, [s.user_id]: { ...draft, section: e.target.value } }))}>
                        {['A', 'B', 'C'].map(sec => <option key={sec} value={sec}>Section {sec}</option>)}
                      </select>
                      <input className="input bg-white text-xs" placeholder="Admission review note…" value={noteVal} onChange={e => setAdmDrafts(d => ({ ...d, [s.user_id]: { ...draft, admission_notes: e.target.value } }))} />
                      <button
                        type="button"
                        onClick={() => run(() => api(`/admin/admissions/${s.user_id}`, {
                          method: 'PATCH',
                          body: { admission_status: stVal, applying_grade: Number(grVal), section: secVal, admission_notes: noteVal || null },
                        }), `Updated ${s.full_name} admission to ${stVal}.`)}
                        className="btn-primary !py-2 text-xs"
                      >
                        Update &amp; Enroll
                      </button>
                    </div>
                  </div>
                )
              })}
              </div>
            </div>
          )}

          {tab === 'recruitment' && (
            <div className="space-y-8">
              <div className="space-y-4">
                <h2 className="text-2xl font-bold text-navy">Public Educator Applications, Interviews &amp; Appointments ({workflow?.educator_applications?.length || 0})</h2>
                {(workflow?.educator_applications || []).map(ea => {
                  const d = edAppDrafts[ea.id] || {}
                  const st = d.status ?? (ea.status === 'submitted' ? 'under_review' : ea.status)
                  const qv = d.qualifications_verified ?? ea.qualifications_verified
                  const intAt = d.interview_at ?? (ea.interview_at ? ea.interview_at.slice(0, 16) : '')
                  const intNotes = d.interview_notes ?? (ea.interview_notes || '')
                  const notes = d.admin_notes ?? (ea.admin_notes || '')
                  return (
                    <div key={ea.id} className="card space-y-3 border-l-4 border-l-lavender-600">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-lg font-extrabold text-navy">{ea.full_name}</h3>
                            <StatusBadge status={ea.status} />
                            {ea.educator_code && <code className="text-xs font-mono font-bold text-teal-600">{ea.educator_code}</code>}
                          </div>
                          <p className="text-sm text-navy/75 mt-1">
                            {ea.email} · {ea.phone || '—'} · Subjects: {(ea.subjects || []).join(', ')} · Exp: {ea.experience_years} yrs · ISL: {ea.isl_level}
                          </p>
                          <p className="text-xs text-navy/65">Qualifications: {(ea.qualifications || []).join(', ')}</p>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {(ea.files || []).map(f => (
                            <button key={f.id} type="button" onClick={() => openFile(f.id)} className="btn-outline !py-1 !px-2.5 text-xs">{f.kind}: {f.filename}</button>
                          ))}
                          {ea.intro_video_url && (
                            <button type="button" onClick={() => openAttachment(ea.intro_video_url)} className="btn-outline !py-1 !px-2.5 text-xs">ISL Intro Video</button>
                          )}
                        </div>
                      </div>

                      <div className="grid gap-2 sm:grid-cols-4 bg-mist p-3 rounded-xl border border-navy/10 text-xs">
                        <select className="input bg-white text-xs" value={st} onChange={e => setEdAppDrafts(p => ({ ...p, [ea.id]: { ...d, status: e.target.value } }))}>
                          {['under_review', 'interview_scheduled', 'selected', 'rejected'].map(x => (
                            <option key={x} value={x}>{x.replace(/_/g, ' ')}</option>
                          ))}
                        </select>
                        <input type="datetime-local" className="input bg-white text-xs" value={intAt} onChange={e => setEdAppDrafts(p => ({ ...p, [ea.id]: { ...d, interview_at: e.target.value } }))} />
                        <input className="input bg-white text-xs" placeholder="Interview link / notes…" value={intNotes} onChange={e => setEdAppDrafts(p => ({ ...p, [ea.id]: { ...d, interview_notes: e.target.value } }))} />
                        <label className="flex items-center gap-2 font-bold cursor-pointer">
                          <input type="checkbox" checked={Boolean(qv)} onChange={e => setEdAppDrafts(p => ({ ...p, [ea.id]: { ...d, qualifications_verified: e.target.checked } }))} className="accent-teal h-4 w-4" />
                          Qualifications Verified
                        </label>
                        <input className="input bg-white text-xs sm:col-span-4" placeholder="Admin review notes…" value={notes} onChange={e => setEdAppDrafts(p => ({ ...p, [ea.id]: { ...d, admin_notes: e.target.value } }))} />
                      </div>

                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => run(() => api(`/admin/educator-applications/${ea.id}/review`, {
                            method: 'PATCH',
                            body: {
                              status: st,
                              qualifications_verified: Boolean(qv),
                              interview_at: intAt ? new Date(intAt).toISOString() : null,
                              interview_notes: intNotes || null,
                              admin_notes: notes || null,
                            },
                          }), `Updated educator application for ${ea.full_name} to ${st}.`)}
                          className="btn-outline !py-1.5 text-xs"
                        >
                          Save Review / Interview
                        </button>
                        {!['rejected', 'active'].includes(ea.status) && (
                          <button
                            type="button"
                            onClick={async () => {
                              const res = await run(() => api(`/admin/educator-applications/${ea.id}/appoint`, { method: 'POST' }))
                              if (res) {
                                setMsg(`Appointed ${ea.full_name} (${res.educator_code})! Activation Link: ${res.activation_link}`)
                              }
                            }}
                            className="btn-primary !py-1.5 text-xs"
                          >
                            Appoint Educator &amp; Send Activation Link
                          </button>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>

              <div className="space-y-4">
                <h2 className="text-xl font-bold text-navy">Appointed &amp; Existing Educators ({adminData.educators.length})</h2>
                {adminData.educators.map(ed => {
                  const draft = recDrafts[ed.user_id] || {}
                  const rStatus = draft.recruitment_status ?? (ed.recruitment_status || 'submitted')
                  const rNotes = draft.recruitment_notes ?? (ed.recruitment_notes || '')
                  return (
                    <div key={ed.user_id} className="card space-y-3">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <div className="flex items-center gap-2">
                            <h3 className="text-lg font-extrabold text-navy">{ed.full_name}</h3>
                            <StatusBadge status={ed.recruitment_status || 'submitted'} />
                            {ed.school_approved && <span className="rounded-full bg-teal-50 text-teal-600 px-2.5 py-0.5 text-xs font-bold">On-Chain Approved</span>}
                          </div>
                          <p className="text-sm text-navy/75">{ed.email} · Subjects: {(ed.subjects || []).join(', ') || '—'} · Exp: {ed.experience_years} yrs · ISL: {ed.isl_level || ed.sign_language}</p>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {(ed.documents || []).map(f => (
                            <button key={f.id} type="button" onClick={() => openFile(f.id)} className="btn-outline !py-1 !px-2.5 text-xs">{f.kind}: {f.filename}</button>
                          ))}
                          <button
                            type="button"
                            onClick={() => run(() => api(`/admin/teachers/${ed.user_id}/approve`, { method: 'POST', body: { approved: !ed.school_approved } }), `${ed.school_approved ? 'Revoked' : 'Approved'} ${ed.full_name} on-chain`)}
                            className="btn-outline !py-1 !px-3 text-xs"
                          >
                            {ed.school_approved ? 'Revoke On-Chain' : 'Approve On-Chain'}
                          </button>
                        </div>
                      </div>

                      <div className="grid gap-2 sm:grid-cols-4 items-center bg-mist p-3 rounded-xl border border-navy/10">
                        <select className="input bg-white text-xs" value={rStatus} onChange={e => setRecDrafts(d => ({ ...d, [ed.user_id]: { ...draft, recruitment_status: e.target.value } }))}>
                          {RECRUITMENT_STATUSES.map(st => <option key={st} value={st}>{st.replace(/_/g, ' ')}</option>)}
                        </select>
                        <input className="input bg-white text-xs sm:col-span-2" placeholder="Interview / Appointment notes…" value={rNotes} onChange={e => setRecDrafts(d => ({ ...d, [ed.user_id]: { ...draft, recruitment_notes: e.target.value } }))} />
                        <button
                          type="button"
                          onClick={() => run(() => api(`/admin/educators/${ed.user_id}/recruitment`, {
                            method: 'PATCH',
                            body: { recruitment_status: rStatus, recruitment_notes: rNotes || null },
                          }), `Updated ${ed.full_name} recruitment status to ${rStatus}.`)}
                          className="btn-primary !py-2 text-xs"
                        >
                          Save Recruitment
                        </button>
                      </div>
                    </div>
                  )
                })}
              </div>

              <div className="space-y-3">
                <h2 className="text-2xl font-bold text-navy flex items-center gap-2"><ShieldCheck className="text-teal" /> Uploaded Certificate Verification Queue</h2>
                {certs.length === 0 ? <p className="card text-navy/70">No educator certificates uploaded.</p> : certs.map(c => (
                  <div key={c.id} className="card flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="font-bold">{c.full_name} · <span className="font-normal text-navy/65">{c.email}</span></p>
                      <p className="text-sm">{c.filename} · <StatusBadge status={c.review_status} /></p>
                    </div>
                    <div className="flex gap-2">
                      <button type="button" className="btn-outline !py-1.5 text-xs" onClick={() => openFile(c.id)}>Open</button>
                      <button type="button" className="btn-primary !py-1.5 text-xs" onClick={() => run(() => api(`/admin/certificates/${c.id}`, { method: 'PATCH', body: { status: 'verified' } }), 'Certificate verified')}>Verify</button>
                      <button type="button" className="btn-outline !py-1.5 text-xs text-red-700" onClick={() => run(() => api(`/admin/certificates/${c.id}`, { method: 'PATCH', body: { status: 'rejected' } }), 'Certificate rejected')}>Reject</button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'academics' && (
            <div className="space-y-8">
              <div className="grid gap-6 lg:grid-cols-2 items-start">
                <form onSubmit={createCourse} className="card space-y-3">
                  <h2 className="text-xl font-bold text-navy flex items-center gap-2"><BookOpen className="text-teal" /> Create Class &amp; Assign Educator</h2>
                  <div className="grid grid-cols-3 gap-3">
                    <label className="block"><span className="text-xs font-semibold block mb-1">Grade (1–10)</span>
                      <select name="grade" defaultValue="8" className="input">{[1,2,3,4,5,6,7,8,9,10].map(n => <option key={n} value={n}>Class {n}</option>)}</select>
                    </label>
                    <label className="block"><span className="text-xs font-semibold block mb-1">Section</span>
                      <select name="section" defaultValue="A" className="input">{['A', 'B', 'C'].map(sec => <option key={sec} value={sec}>{sec}</option>)}</select>
                    </label>
                    <label className="block"><span className="text-xs font-semibold block mb-1">Subject</span>
                      <select name="subject" className="input">{SUBJECTS.map(s => <option key={s} value={s}>{s}</option>)}</select>
                    </label>
                  </div>
                  <label className="block"><span className="text-sm font-semibold block mb-1">Course Title</span><input name="title" required minLength={4} className="input" placeholder="e.g. Class 8 Mathematics – ISL Track" /></label>
                  <label className="block"><span className="text-sm font-semibold block mb-1">Appointed Educator</span>
                    <select name="teacher_id" className="input">
                      <option value="">Unassigned</option>
                      {activeTeachers.map(t => <option key={t.user_id} value={t.user_id}>{t.full_name}</option>)}
                    </select>
                  </label>
                  <textarea name="description" required minLength={5} rows="2" className="input" placeholder="Course curriculum overview…" />
                  <button className="btn-primary">Create Class Course</button>
                </form>

                <form onSubmit={addTimetable} className="card space-y-3">
                  <h2 className="text-xl font-bold text-navy flex items-center gap-2"><Calendar className="text-teal" /> Add Timetable Slot</h2>
                  <select name="course_id" required className="input">
                    {adminData.courses.map(c => <option key={c.id} value={c.id}>Class {c.grade}-{c.section || 'A'} · {c.subject} ({c.teacher_name || 'Unassigned'})</option>)}
                  </select>
                  <div className="grid grid-cols-3 gap-3">
                    <select name="day_of_week" className="input">{DAYS.map(d => <option key={d} value={d}>{d}</option>)}</select>
                    <input name="start_time" type="time" defaultValue="10:00" required className="input" />
                    <input name="end_time" type="time" defaultValue="10:45" required className="input" />
                  </div>
                  <input name="room_label" defaultValue="Live ISL Studio" className="input" placeholder="Classroom Label" />
                  <button className="btn-primary">Schedule Class Slot</button>
                </form>
              </div>

              <div className="card space-y-3">
                <h2 className="text-xl font-bold text-navy">All School Classes &amp; Educator Assignments ({adminData.courses.length})</h2>
                {adminData.courses.map(c => (
                  <div key={c.id} className="rounded-xl bg-mist p-3.5 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="font-bold text-navy">Class {c.grade}-{c.section || 'A'} · {c.subject} — {c.title}</p>
                      <p className="text-xs text-navy/70">Current Educator: {c.teacher_name || 'Unassigned'} · {c.lesson_count} lessons</p>
                    </div>
                    <select
                      className="input bg-white !w-auto text-xs"
                      defaultValue={c.teacher_id || ''}
                      onChange={e => reassignCourse(c, e.target.value)}
                    >
                      <option value="">Unassigned</option>
                      {activeTeachers.map(t => <option key={t.user_id} value={t.user_id}>{t.full_name}</option>)}
                    </select>
                  </div>
                ))}
              </div>

              <div className="card space-y-3">
                <h2 className="text-xl font-bold text-navy">Weekly School Timetable ({adminData.timetable.length} slots)</h2>
                <ul className="space-y-2">
                  {adminData.timetable.map(t => (
                    <li key={t.id} className="rounded-xl bg-mist px-4 py-2.5 flex items-center justify-between text-sm">
                      <span><strong>{t.day_of_week}</strong> {t.start_time}–{t.end_time} · Class {t.grade}-{t.section || 'A'} {t.subject} ({t.room_label})</span>
                      <button type="button" onClick={() => run(() => api(`/admin/timetable/${t.id}`, { method: 'DELETE' }), 'Timetable slot removed.')} className="text-red-700 hover:underline text-xs flex items-center gap-1"><Trash2 size={13} /> Remove</button>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}

          {tab === 'exams_certs' && (
            <div className="space-y-8">
              <div className="card space-y-3">
                <h2 className="text-xl font-bold text-navy">Exam Result Publication</h2>
                {adminData.exams.map(ex => (
                  <div key={ex.id} className="rounded-xl bg-mist p-3.5 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="font-bold text-navy">{ex.title} <span className="text-teal-600">· Class {ex.grade} {ex.subject}</span></p>
                      <p className="text-xs text-navy/70">Submissions: {ex.submissions} · Status: {ex.results_published ? 'Published to Report Cards' : 'Draft / Awaiting Publication'}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => run(() => api(`/admin/exams/${ex.id}/publish`, { method: 'PATCH' }), `${ex.results_published ? 'Unpublished' : 'Published'} results for ${ex.title}.`)}
                      className={ex.results_published ? 'btn-outline !py-1.5 text-xs' : 'btn-primary !py-1.5 text-xs'}
                    >
                      {ex.results_published ? 'Unpublish Results' : 'Publish Exam Results'}
                    </button>
                  </div>
                ))}
              </div>

              <div className="space-y-3">
                <h2 className="text-2xl font-bold text-navy flex items-center gap-2"><Coins className="text-teal" /> Course Completions, QR Certificates &amp; Scholarships</h2>
                {school.completions.length === 0 ? <p className="card text-navy/70">No student lesson completions yet.</p> : school.completions.map(c => (
                  <div key={`${c.student_id}-${c.course_id}`} className="card flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="font-bold">{c.student_name} <span className="font-normal text-navy/60">· {c.course_title}</span></p>
                      <p className="text-sm text-navy/75">Passed {c.lessons_passed}/{c.total_lessons} lessons {c.cert_code ? `· Cert: ${c.cert_code} (${c.cert_status})` : ''}</p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {!c.cert_id && (
                        <button type="button" className="btn-primary !py-1.5 text-xs" onClick={() => run(() => api('/admin/certificates/issue', { method: 'POST', body: { student_id: c.student_id, course_id: c.course_id } }), 'Certificate issued on-chain')}>Issue QR Certificate</button>
                      )}
                      {c.cert_id && !c.scholarship_tx && (
                        <button type="button" className="btn-outline !py-1.5 text-xs" onClick={() => run(() => api('/admin/scholarships/release', { method: 'POST', body: { student_id: c.student_id, course_id: c.course_id, amount_eth: '0.1' } }), 'Milestone scholarship released (0.1 test ETH)')}>Release 0.1 ETH Scholarship</button>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              <div className="space-y-3">
                <h2 className="text-2xl font-bold text-navy flex items-center gap-2"><Award className="text-teal" /> Issued QR Certificates</h2>
                {school.certificates.map(c => (
                  <div key={c.id} className="card flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="font-bold">{c.student_name} · <span className="text-teal-600">{c.course_title}</span></p>
                      <p className="text-xs font-mono text-navy/70">Code: {c.cert_code} · Status: {c.status.toUpperCase()}</p>
                    </div>
                    <div className="flex gap-2">
                      <Link to={`/verify/${c.cert_code}`} className="btn-outline !py-1.5 text-xs">Verify QR</Link>
                      {c.status === 'active' && (
                        <button type="button" className="btn-outline !py-1.5 text-xs text-red-700" onClick={() => run(() => api(`/admin/certificates/${c.id}/revoke`, { method: 'POST' }), `Revoked ${c.cert_code} on-chain`)}>
                          <XCircle size={14} /> Revoke
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </section>
  )
}
