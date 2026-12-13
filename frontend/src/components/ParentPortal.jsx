import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Award, Bell, BookOpen, Calendar, CreditCard, Download, GraduationCap, KeyRound, Plus, Receipt, Upload, Users } from 'lucide-react'
import { api, uploadPublicFile } from '../api.js'
import { GatewayPaymentModal, downloadFeeReceipt } from '../pages/Admissions.jsx'

export default function ParentPortal() {
  const [data, setData] = useState(null)
  const [showAdd, setShowAdd] = useState(false)
  const [docs, setDocs] = useState([])
  const [payingInvoice, setPayingInvoice] = useState(null)
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')

  const load = () => api('/parent/portal').then(setData).catch(e => setErr(e.message))

  useEffect(() => { load() }, [])

  const uploadDoc = async (e) => {
    const f = e.target.files[0]
    e.target.value = ''
    if (!f) return
    try {
      const up = await uploadPublicFile(f, 'admission_doc')
      setDocs(xs => [...xs, up])
    } catch (x) {
      setErr(x.message)
    }
  }

  const addChildApplication = async (e) => {
    e.preventDefault()
    setErr('')
    setMsg('')
    const f = Object.fromEntries(new FormData(e.target))
    try {
      const res = await api('/public/student-admissions', {
        method: 'POST',
        body: {
          submitted_by_role: 'parent',
          student_name: f.student_name,
          student_email: f.student_email || null,
          dob: f.dob || null,
          age: Number(f.age) || 12,
          guardian_name: data.profile.full_name,
          guardian_phone: data.profile.phone || f.guardian_phone || '',
          guardian_email: data.profile.email,
          relationship: data.profile.relationship || 'Parent / Guardian',
          address: f.address || data.profile.address || '',
          location: data.profile.location || '',
          previous_school: f.previous_school || null,
          applying_grade: Number(f.applying_grade) || 8,
          preferred_sign_language: f.preferred_sign_language || 'Indian Sign Language (ISL)',
          supporting_doc_ids: docs.map(d => d.id),
          submit_now: true,
        },
      })
      setMsg(`Submitted admission for ${f.student_name} (${res.application_id}).`)
      setShowAdd(false)
      setDocs([])
      e.target.reset()
      await load()
    } catch (x) {
      setErr(x.message)
    }
  }

  const downloadReceipt = async (invoiceId) => {
    try {
      const rec = await api(`/admissions/invoices/${invoiceId}/receipt`)
      downloadFeeReceipt(rec)
    } catch (x) {
      setErr(x.message)
    }
  }

  if (!data) return <p className="py-10">{err || 'Loading Parent / Guardian Dashboard…'}</p>

  const { profile, applications, children, announcements } = data

  return (
    <div className="space-y-8">
      <div className="card bg-gradient-to-r from-lavender/45 via-white to-teal-50/60 flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-wide text-teal-600">SignTeach Family &amp; Guardian Interface</p>
          <h1 className="text-3xl font-extrabold text-navy">Welcome, {profile.full_name}</h1>
          <p className="text-sm text-navy/75 mt-0.5">
            {profile.relationship} · Manage children&apos;s admissions, fee invoices, receipts, credentials, attendance, and exam results.
          </p>
        </div>
        <button type="button" onClick={() => setShowAdd(v => !v)} className="btn-primary text-sm">
          <Plus size={16} /> {showAdd ? 'Close Child Form' : 'Add Child Admission'}
        </button>
      </div>

      {msg && <p role="status" className="rounded-xl bg-teal-50 border border-teal/20 text-teal-600 p-3 font-semibold text-sm">{msg}</p>}
      {err && <p role="alert" className="rounded-xl bg-red-50 border border-red-200 text-red-700 p-3 text-sm">{err}</p>}

      {showAdd && (
        <form onSubmit={addChildApplication} className="card border-2 border-teal grid gap-4 sm:grid-cols-2">
          <h2 className="text-xl font-bold text-navy sm:col-span-2">Submit Admission Application for a Child</h2>
          <label className="block"><span className="text-sm font-semibold block mb-1">Child Full Name</span><input name="student_name" required className="input" /></label>
          <label className="block"><span className="text-sm font-semibold block mb-1">Child Email (Optional)</span><input name="student_email" type="email" className="input" /></label>
          <label className="block"><span className="text-sm font-semibold block mb-1">Date of Birth</span><input name="dob" type="date" required className="input" /></label>
          <label className="block"><span className="text-sm font-semibold block mb-1">Age</span><input name="age" type="number" min="5" max="120" required defaultValue="12" className="input" /></label>
          <label className="block"><span className="text-sm font-semibold block mb-1">Applying Class (1–10)</span>
            <select name="applying_grade" defaultValue="8" className="input">{[1,2,3,4,5,6,7,8,9,10].map(g => <option key={g} value={g}>Class {g}</option>)}</select>
          </label>
          <label className="block"><span className="text-sm font-semibold block mb-1">Preferred Sign Language</span><input name="preferred_sign_language" defaultValue="Indian Sign Language (ISL)" className="input" /></label>
          <label className="block"><span className="text-sm font-semibold block mb-1">Previous School</span><input name="previous_school" className="input" /></label>
          <label className="block"><span className="text-sm font-semibold block mb-1">Guardian Phone</span><input name="guardian_phone" defaultValue={profile.phone || ''} required className="input" /></label>
          <label className="block sm:col-span-2"><span className="text-sm font-semibold block mb-1">Residential Address</span><input name="address" defaultValue={profile.address || ''} required className="input" /></label>
          <div className="sm:col-span-2 flex flex-wrap items-center gap-3 bg-mist p-3 rounded-xl">
            <label className="btn-outline !py-1.5 text-xs cursor-pointer"><Upload size={14} /> Upload Child Docs (Birth Cert / Marks) <input type="file" accept=".pdf,image/*" onChange={uploadDoc} className="sr-only" /></label>
            <span className="text-xs text-teal-600 font-semibold">{docs.length} document(s) attached</span>
          </div>
          <div className="sm:col-span-2"><button className="btn-primary">Submit Child Admission Application</button></div>
        </form>
      )}

      {/* Child Admission Applications & Fee Invoices */}
      <div className="space-y-4">
        <h2 className="text-2xl font-bold text-navy flex items-center gap-2"><Users className="text-teal" /> Children&apos;s Admission Applications &amp; Fees ({applications.length})</h2>
        {applications.length === 0 ? (
          <p className="card text-navy/70">No child applications submitted yet. Click &quot;Add Child Admission&quot; above to begin.</p>
        ) : applications.map(app => (
          <div key={app.id} className="card space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-xl font-extrabold text-navy">{app.student_name}</h3>
                  <span className="rounded-full bg-lavender px-2.5 py-0.5 text-xs font-bold capitalize text-lavender-600">{app.status.replace(/_/g, ' ')}</span>
                  <code className="text-xs font-mono text-navy/70">{app.application_id}</code>
                </div>
                <p className="text-sm text-navy/75 mt-1">
                  Class {app.applying_grade} Section {app.assigned_section} · Sign Language: {app.preferred_sign_language} · Tracking Code: <code className="font-mono font-bold">{app.tracking_code}</code>
                </p>
                {app.admin_notes && <p className="text-xs text-navy/75 mt-1"><strong>Admin Note:</strong> {app.admin_notes}</p>}
              </div>
            </div>

            {app.invoice && (
              <div className="rounded-xl bg-mist p-4 border border-navy/10 flex flex-wrap items-center justify-between gap-3 text-sm">
                <div>
                  <p className="font-bold text-navy">Invoice {app.invoice.invoice_number} · <span className="uppercase text-teal-600">{app.invoice.status.replace(/_/g, ' ')}</span></p>
                  <p className="text-xs text-navy/75">Base: ₹{app.invoice.base_fee} · Concession: -₹{app.invoice.concession_amount} · <strong>Net Payable: ₹{app.invoice.net_amount}</strong></p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {app.invoice.status === 'pending' && (
                    <button type="button" onClick={() => setPayingInvoice(app.invoice)} className="btn-primary !py-2 text-xs">
                      <CreditCard size={14} /> Pay ₹{app.invoice.net_amount} Online
                    </button>
                  )}
                  {(app.invoice.status === 'paid_verified' || app.invoice.status === 'waived') && (
                    <button type="button" onClick={() => downloadReceipt(app.invoice.id)} className="btn-outline !py-2 text-xs">
                      <Download size={14} /> Download Fee Receipt ({app.invoice.receipt_number || 'Waived'})
                    </button>
                  )}
                </div>
              </div>
            )}

            {app.credentials_activated && (
              <div className="rounded-xl bg-teal-50 border border-teal/25 p-4 text-sm space-y-1">
                <p className="font-bold text-teal-600 flex items-center gap-1.5"><KeyRound size={16} /> Student Credentials Delivered</p>
                <p className="text-navy font-mono text-xs">{app.credential_delivery_note || `Login Email: ${app.generated_login_email}`}</p>
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Enrolled Children Academic Progress Monitoring */}
      {children.length > 0 && (
        <div className="space-y-5">
          <h2 className="text-2xl font-bold text-navy flex items-center gap-2"><GraduationCap className="text-teal" /> Enrolled Children — Academic Monitoring</h2>
          {children.map(ch => (
            <div key={ch.student.id} className="card space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-navy/10 pb-3">
                <div>
                  <h3 className="text-2xl font-extrabold text-navy">{ch.student.full_name}</h3>
                  <p className="text-sm text-navy/75">Class {ch.student.applying_grade} · Section {ch.student.section} · Login: <code className="font-mono">{ch.student.email}</code></p>
                </div>
                <div className="rounded-xl bg-teal-50 px-4 py-2 text-center">
                  <p className="text-xs text-navy/70">Attendance Rate</p>
                  <p className="text-2xl font-extrabold text-teal-600">{ch.attendance_pct}%</p>
                </div>
              </div>

              <div className="grid gap-4 md:grid-cols-3 text-sm">
                <div className="rounded-xl bg-mist p-4 space-y-2">
                  <p className="font-bold text-navy flex items-center gap-1.5"><BookOpen size={15} className="text-teal" /> Subjects &amp; Faculty</p>
                  {ch.courses.map(c => <p key={c.id} className="text-xs"><strong>{c.subject}:</strong> {c.teacher_name || 'Assigned'}</p>)}
                </div>
                <div className="rounded-xl bg-mist p-4 space-y-2">
                  <p className="font-bold text-navy flex items-center gap-1.5"><Calendar size={15} className="text-teal" /> Recent Attendance</p>
                  {ch.attendance.length === 0 ? <p className="text-xs text-navy/60">No sessions marked yet.</p> : ch.attendance.slice(0, 5).map((a, i) => (
                    <p key={i} className="text-xs">{a.session_date} · {a.subject}: <strong className="capitalize">{a.status}</strong></p>
                  ))}
                </div>
                <div className="rounded-xl bg-mist p-4 space-y-2">
                  <p className="font-bold text-navy flex items-center gap-1.5"><Award size={15} className="text-teal" /> Exam Results &amp; Certificates</p>
                  {ch.exams.length === 0 ? <p className="text-xs text-navy/60">No published exam results yet.</p> : ch.exams.map((ex, i) => (
                    <p key={i} className="text-xs"><strong>{ex.title}:</strong> {ex.total_marks}/{ex.max_marks}</p>
                  ))}
                  {ch.certificates.map(cert => (
                    <Link key={cert.cert_code} to={`/verify/${cert.cert_code}`} className="block text-xs text-teal-600 font-bold underline">QR Cert: {cert.cert_code}</Link>
                  ))}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {announcements.length > 0 && (
        <div className="card space-y-2">
          <h2 className="text-lg font-bold text-navy flex items-center gap-2"><Bell className="text-teal" size={18} /> School Notices</h2>
          {announcements.map(a => (
            <div key={a.id} className="rounded-xl bg-mist p-3 text-sm">
              <p className="font-bold text-navy">{a.title}</p>
              <p className="text-navy/80 text-xs mt-0.5">{a.body}</p>
            </div>
          ))}
        </div>
      )}

      {payingInvoice && (
        <GatewayPaymentModal
          invoice={payingInvoice}
          onVerified={(res) => {
            setPayingInvoice(null)
            setMsg(`Payment verified! Receipt ${res.receipt_number} generated.`)
            load()
          }}
          onClose={() => setPayingInvoice(null)}
        />
      )}
    </div>
  )
}
