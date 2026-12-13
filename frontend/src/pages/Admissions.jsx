import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { CheckCircle2, ClipboardEdit, CreditCard, Download, GraduationCap, Receipt, Search, ShieldCheck, Upload, Users } from 'lucide-react'
import { api, uploadPublicFile } from '../api.js'
import { useAuth } from '../auth.jsx'

const APP_PIPELINE = [
  ['submitted', 'Submitted'],
  ['under_review', 'Under Review'],
  ['approved', 'Approved'],
  ['payment_pending', 'Payment Pending'],
  ['payment_verified', 'Payment Verified'],
  ['enrolled', 'Enrolled'],
]

const DEMO_ADMISSION = {
  student_name: 'Aarav Kumar',
  student_email: 'aarav.demo@example.com',
  dob_display: '15-06-2012',
  dob_iso: '2012-06-15',
  age: '14',
  applying_grade: '8',
  applying_grade_label: 'Class 8',
  preferred_sign_language: 'Indian Sign Language (ISL)',
  guardian_name: 'Suresh Kumar',
  guardian_phone: '9876543210',
  guardian_email: 'parent.demo@example.com',
  relationship: 'Father',
  location: 'Visakhapatnam, Andhra Pradesh',
  student_phone: '9876501234',
  address: 'MVP Colony, Visakhapatnam',
  previous_school: 'Government High School',
  previous_education: 'Completed Class 7',
  accessibility_prefs: 'Visual Captions, Clear Hand Signing View',
}

export function GatewayPaymentModal({ invoice, trackingParams, onVerified, onClose }) {
  const [order, setOrder] = useState(null)
  const [method, setMethod] = useState('UPI (Google Pay / PhonePe)')
  const [step, setStep] = useState('init')
  const [err, setErr] = useState('')

  useEffect(() => {
    api(`/admissions/invoices/${invoice.id}/create-order`, {
      method: 'POST',
      body: trackingParams || {},
    })
      .then(o => { setOrder(o); setStep('ready') })
      .catch(e => setErr(e.message))
  }, [invoice.id])

  const authorizeAndVerify = async () => {
    if (!order) return
    setStep('processing')
    setErr('')
    try {
      const gw = await api('/admissions/gateway-checkout/authorize', {
        method: 'POST',
        body: { invoice_id: invoice.id, order_id: order.order_id, payment_method: method },
      })
      const verified = await api('/admissions/payments/verify', {
        method: 'POST',
        body: {
          invoice_id: invoice.id,
          order_id: gw.order_id,
          payment_id: gw.payment_id,
          signature: gw.signature,
          ...(trackingParams || {}),
        },
      })
      onVerified(verified)
    } catch (e) {
      setErr(e.message)
      setStep('ready')
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-navy/60 backdrop-blur-sm flex items-center justify-center p-4" role="dialog" aria-modal="true">
      <div className="card max-w-md w-full space-y-4">
        <div className="flex items-center justify-between border-b border-navy/10 pb-3">
          <div className="flex items-center gap-2 font-extrabold text-navy"><ShieldCheck className="text-teal" /> SignTeach Fee Gateway</div>
          <button type="button" onClick={onClose} className="text-sm font-bold text-navy/60 hover:text-navy">Close</button>
        </div>
        {err && <p role="alert" className="rounded-xl bg-red-50 text-red-700 p-3 text-sm">{err}</p>}
        {order ? (
          <div className="space-y-3 text-sm">
            <div className="rounded-xl bg-mist p-3.5 space-y-1">
              <p><strong>Invoice:</strong> {order.invoice_number}</p>
              <p><strong>Order ID:</strong> <code className="font-mono text-xs">{order.order_id}</code></p>
              <p className="text-lg font-extrabold text-teal-600">Payable Amount: ₹{order.amount_inr}</p>
            </div>
            <label className="block">
              <span className="font-semibold block mb-1">Payment Method</span>
              <select className="input" value={method} onChange={e => setMethod(e.target.value)}>
                <option>UPI (Google Pay / PhonePe)</option>
                <option>Debit / Credit Card</option>
                <option>NetBanking</option>
              </select>
            </label>
            <p className="text-xs text-navy/65">
              Payment authorization is cryptographically signed and verified server-side via HMAC before receipt issuance.
            </p>
            <button type="button" disabled={step !== 'ready'} onClick={authorizeAndVerify} className="btn-primary w-full">
              {step === 'processing' ? 'Verifying Gateway Signature…' : `Authorize & Pay ₹${order.amount_inr}`}
            </button>
          </div>
        ) : <p className="text-sm">Creating secure gateway order…</p>}
      </div>
    </div>
  )
}

export function downloadFeeReceipt(receipt) {
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>Receipt ${receipt.receipt_number}</title><style>body{font-family:system-ui,sans-serif;max-width:680px;margin:32px auto;color:#0B1F3A}h1{color:#0E8F83}table{width:100%;border-collapse:collapse;margin:16px 0}th,td{border:1px solid #cbd5e1;padding:10px;text-align:left}</style></head><body><h1>SignTeach Online School – Official Fee Receipt</h1><p><strong>Receipt Number:</strong> ${receipt.receipt_number} · <strong>Invoice:</strong> ${receipt.invoice_number}</p><p><strong>Student:</strong> ${receipt.student_name} (${receipt.application_id})</p><table><tbody><tr><th>Base Tuition Fee</th><td>₹${receipt.base_fee}</td></tr><tr><th>Scholarship / Concession</th><td>-₹${receipt.concession_amount}</td></tr><tr><th>Net Amount Settled</th><td><strong>₹${receipt.net_amount} (${receipt.currency})</strong></td></tr><tr><th>Verification Method</th><td>${receipt.verified_by}</td></tr><tr><th>Gateway Payment ID</th><td>${receipt.gateway_payment_id || 'Fee Waived'}</td></tr></tbody></table><p style="font-size:12px;color:#64748b">Generated by SignTeach Independent Online School</p></body></html>`
  const blob = new Blob([html], { type: 'text/html' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = `SignTeach-Receipt-${receipt.receipt_number}.html`
  a.click()
}

export default function Admissions() {
  const [params] = useSearchParams()
  const { user } = useAuth()
  const initMode = params.get('mode') === 'parent' ? 'parent' : params.get('mode') === 'track' ? 'track' : 'student'
  const formRef = useRef(null)
  const [mode, setMode] = useState(initMode)
  const [docs, setDocs] = useState([])
  const [busyDoc, setBusyDoc] = useState(false)
  const [created, setCreated] = useState(null)
  const [trackForm, setTrackForm] = useState({ application_id: '', tracking_code: '' })
  const [tracked, setTracked] = useState(null)
  const [payingInvoice, setPayingInvoice] = useState(null)
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  const fillDemoApplication = () => {
    const form = formRef.current
    if (!form) return
    const setField = (name, val) => {
      if (form.elements[name]) form.elements[name].value = val
    }
    setField('student_name', DEMO_ADMISSION.student_name)
    setField('student_email', DEMO_ADMISSION.student_email)
    setField('dob', DEMO_ADMISSION.dob_iso)
    setField('age', DEMO_ADMISSION.age)
    setField('applying_grade', DEMO_ADMISSION.applying_grade)
    setField('preferred_sign_language', DEMO_ADMISSION.preferred_sign_language)
    setField('guardian_name', DEMO_ADMISSION.guardian_name)
    setField('guardian_phone', DEMO_ADMISSION.guardian_phone)
    setField('guardian_email', DEMO_ADMISSION.guardian_email)
    setField('relationship', DEMO_ADMISSION.relationship)
    setField('location', DEMO_ADMISSION.location)
    setField('student_phone', DEMO_ADMISSION.student_phone)
    setField('address', DEMO_ADMISSION.address)
    setField('previous_school', DEMO_ADMISSION.previous_school)
    setField('previous_education', DEMO_ADMISSION.previous_education)
    setField('accessibility_prefs', DEMO_ADMISSION.accessibility_prefs)
    form.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const handleUploadDoc = async (e) => {
    const file = e.target.files[0]
    e.target.value = ''
    if (!file) return
    setBusyDoc(true)
    setErr('')
    try {
      const f = await uploadPublicFile(file, 'admission_doc')
      setDocs(d => [...d, f])
    } catch (x) {
      setErr(x.message)
    } finally {
      setBusyDoc(false)
    }
  }

  const submitAdmission = async (e, submitNow = true) => {
    e.preventDefault()
    setErr('')
    setMsg('')
    setBusy(true)
    const f = Object.fromEntries(new FormData(e.target))
    try {
      const res = await api('/public/student-admissions', {
        method: 'POST',
        body: {
          submitted_by_role: mode === 'parent' ? 'parent' : 'student',
          student_name: f.student_name,
          student_email: f.student_email || null,
          student_phone: f.student_phone || null,
          dob: f.dob || null,
          age: Number(f.age) || null,
          guardian_name: f.guardian_name || null,
          guardian_phone: f.guardian_phone || null,
          guardian_email: f.guardian_email || null,
          relationship: f.relationship || 'Parent / Guardian',
          address: f.address || null,
          location: f.location || null,
          previous_school: f.previous_school || null,
          previous_education: f.previous_education || null,
          applying_grade: Number(f.applying_grade) || 8,
          preferred_sign_language: f.preferred_sign_language || 'Indian Sign Language (ISL)',
          accessibility_prefs: f.accessibility_prefs || null,
          supporting_doc_ids: docs.map(d => d.id),
          submit_now: submitNow,
        },
      })
      setCreated(res)
      setTrackForm({ application_id: res.application_id, tracking_code: res.tracking_code })
      setMsg(submitNow ? 'Admission application submitted!' : 'Draft saved with Application ID.')
      e.target.reset()
      setDocs([])
    } catch (x) {
      setErr(x.message)
    } finally {
      setBusy(false)
    }
  }

  const fetchTracked = async (appId = trackForm.application_id, code = trackForm.tracking_code) => {
    setErr('')
    try {
      const res = await api('/public/admissions/track', {
        method: 'POST',
        body: { application_id: appId.trim(), tracking_code: code.trim() },
      })
      setTracked(res)
    } catch (x) {
      setTracked(null)
      setErr(x.message)
    }
  }

  const openReceipt = async (invoiceId) => {
    try {
      const rec = await api(`/admissions/invoices/${invoiceId}/receipt?app_id=${encodeURIComponent(trackForm.application_id)}&tracking=${encodeURIComponent(trackForm.tracking_code)}`)
      downloadFeeReceipt(rec)
    } catch (x) {
      setErr(x.message)
    }
  }

  return (
    <section className="mx-auto max-w-6xl px-5 py-12 space-y-8">
      <div className="card bg-gradient-to-r from-teal-50/70 via-white to-lavender/40 flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-sm font-bold text-teal-600">SignTeach Independent Online School</p>
          <h1 className="text-4xl font-extrabold text-navy mt-1">Student Admissions &amp; Parent Enrollment</h1>
          <p className="text-navy/75 mt-2 max-w-3xl">
            Apply independently as a Deaf/hard-of-hearing student, enroll one or more children as a Parent/Guardian, or track an existing application and complete verified fee payment.
          </p>
        </div>
      </div>

      {/* Mode Switcher */}
      <div className="grid gap-3 sm:grid-cols-3">
        {[
          ['student', 'Student Admission', 'Apply independently for Classes 1–10', GraduationCap],
          ['parent', 'Parent / Guardian Enrollment', 'Enroll children & manage fees/progress', Users],
          ['track', 'Track Application & Pay Fee', 'Check status, pay invoice & get receipt', Search],
        ].map(([id, title, sub, Icon]) => (
          <button
            key={id}
            type="button"
            onClick={() => { setMode(id); setErr(''); setMsg('') }}
            className={`text-left rounded-2xl border-2 p-4 transition ${mode === id ? 'border-teal bg-teal-50/70' : 'border-navy/10 bg-white hover:border-navy/30'}`}
          >
            <Icon className={mode === id ? 'text-teal mb-2' : 'text-navy/60 mb-2'} size={22} />
            <p className="font-bold text-navy">{title}</p>
            <p className="text-xs text-navy/65 mt-0.5">{sub}</p>
          </button>
        ))}
      </div>

      {msg && <p role="status" className="rounded-xl bg-teal-50 border border-teal/20 text-teal-600 p-3 font-semibold text-sm">{msg}</p>}
      {err && <p role="alert" className="rounded-xl bg-red-50 border border-red-200 text-red-700 p-3 text-sm">{err}</p>}

      {created && (
        <div className="card border-2 border-teal bg-teal-50/50 space-y-2">
          <p className="font-extrabold text-teal-600 flex items-center gap-2"><CheckCircle2 size={20} /> Save Your Admission Tracking Credentials</p>
          <p className="text-sm text-navy">
            Application ID: <code className="font-mono font-extrabold text-navy bg-white px-2 py-0.5 rounded">{created.application_id}</code> ·
            Tracking Code: <code className="font-mono font-extrabold text-navy bg-white px-2 py-0.5 rounded">{created.tracking_code}</code>
          </p>
          <button type="button" onClick={() => { setMode('track'); fetchTracked(created.application_id, created.tracking_code) }} className="btn-primary !py-1.5 text-xs">
            View Application Status Now
          </button>
        </div>
      )}

      {mode === 'parent' && !user && (
        <div className="card border-2 border-lavender bg-lavender/25 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1 max-w-2xl">
            <h2 className="text-xl font-extrabold text-navy">Recommended: Create or Sign Into Your Parent / Guardian Account</h2>
            <p className="text-sm text-navy/75">
              With a Parent account you can enroll multiple children, view approved fee invoices, pay online, download receipts, receive student login credentials, and monitor attendance &amp; exam results.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link to="/register?role=parent" className="btn-primary text-sm">Register Parent Account</Link>
            <Link to="/login" className="btn-outline text-sm">Parent Login</Link>
          </div>
        </div>
      )}

      {(mode === 'student' || mode === 'parent') && (
        <>
          <form ref={formRef} onSubmit={e => submitAdmission(e, true)} className="card grid gap-4 sm:grid-cols-2">
            <h2 className="text-2xl font-bold text-navy sm:col-span-2">
              {mode === 'parent' ? 'Child Admission Application' : 'Independent Student Admission Form'}
            </h2>
            <label className="block"><span className="text-sm font-semibold block mb-1">Student Full Name</span><input name="student_name" required minLength={2} className="input" /></label>
            <label className="block"><span className="text-sm font-semibold block mb-1">Student Email (Optional)</span><input name="student_email" type="email" className="input" /></label>
            <label className="block"><span className="text-sm font-semibold block mb-1">Date of Birth</span><input name="dob" type="date" required className="input" /></label>
            <label className="block"><span className="text-sm font-semibold block mb-1">Student Age</span><input name="age" type="number" min="5" max="120" required defaultValue="14" className="input" /></label>
            <label className="block"><span className="text-sm font-semibold block mb-1">Applying Class / Standard</span>
              <select name="applying_grade" defaultValue="8" className="input">
                {[1,2,3,4,5,6,7,8,9,10].map(g => <option key={g} value={g}>Class {g}</option>)}
              </select>
            </label>
            <label className="block"><span className="text-sm font-semibold block mb-1">Preferred Sign / Communication Language</span>
              <input name="preferred_sign_language" defaultValue="Indian Sign Language (ISL)" required className="input" />
            </label>
            <label className="block"><span className="text-sm font-semibold block mb-1">Parent / Guardian Name</span><input name="guardian_name" required defaultValue={user?.role === 'parent' ? user.full_name : ''} className="input" /></label>
            <label className="block"><span className="text-sm font-semibold block mb-1">Guardian Phone</span><input name="guardian_phone" required className="input" /></label>
            <label className="block"><span className="text-sm font-semibold block mb-1">Guardian Email (Receives Credentials)</span><input name="guardian_email" type="email" required defaultValue={user?.role === 'parent' ? user.email : ''} className="input" /></label>
            <label className="block"><span className="text-sm font-semibold block mb-1">Relationship</span>
              <select name="relationship" defaultValue="Mother / Father / Guardian" className="input">
                <option value="Mother / Father / Guardian">Mother / Father / Guardian</option>
                <option value="Father">Father</option>
                <option value="Mother">Mother</option>
                <option value="Guardian">Guardian</option>
              </select>
            </label>
            <label className="block"><span className="text-sm font-semibold block mb-1">City / State</span><input name="location" required className="input" /></label>
            <label className="block"><span className="text-sm font-semibold block mb-1">Student Phone (Optional)</span><input name="student_phone" className="input" /></label>
            <label className="block sm:col-span-2"><span className="text-sm font-semibold block mb-1">Residential Address</span><input name="address" required className="input" /></label>
            <label className="block"><span className="text-sm font-semibold block mb-1">Previous School</span><input name="previous_school" className="input" /></label>
            <label className="block"><span className="text-sm font-semibold block mb-1">Previous Education</span><input name="previous_education" placeholder="e.g. Completed Class 7" className="input" /></label>
            <label className="block sm:col-span-2"><span className="text-sm font-semibold block mb-1">Accessibility &amp; Learning Preferences</span><input name="accessibility_prefs" defaultValue="Visual Captions, Clear Hand Signing View" className="input" /></label>

            <div className="sm:col-span-2 rounded-xl bg-mist p-4 border border-navy/10 space-y-2">
              <p className="text-sm font-bold text-navy">Supporting Documents (Birth Certificate / Audiogram / Previous Report Card)</p>
              <label className="btn-outline !py-1.5 !px-3 text-xs cursor-pointer inline-flex">
                <Upload size={14} /> {busyDoc ? 'Uploading…' : 'Upload Supporting Document'}
                <input type="file" accept=".pdf,image/*" onChange={handleUploadDoc} className="sr-only" />
              </label>
              {docs.length > 0 && (
                <ul className="text-xs text-teal-600 font-semibold space-y-1">
                  {docs.map(d => <li key={d.id}>✓ {d.filename}</li>)}
                </ul>
              )}
            </div>

            <div className="sm:col-span-2 flex flex-wrap gap-3">
              <button className="btn-primary" disabled={busy}>{busy ? 'Submitting…' : 'Submit Admission Application'}</button>
              <button type="button" disabled={busy} onClick={e => submitAdmission({ preventDefault: () => {}, target: e.target.form }, false)} className="btn-outline">Save as Draft</button>
            </div>
          </form>

          <div className="flex justify-start">
            <button
              type="button"
              onClick={fillDemoApplication}
              className="btn-primary !rounded-xl !px-5 !py-2.5 text-sm shadow-sm"
            >
              <ClipboardEdit size={16} /> Try Demo Application
            </button>
          </div>
        </>
      )}

      {mode === 'track' && (
        <div className="space-y-6">
          <form onSubmit={e => { e.preventDefault(); fetchTracked() }} className="card grid gap-4 sm:grid-cols-3 items-end">
            <label className="block"><span className="text-sm font-semibold block mb-1">Application ID</span><input required value={trackForm.application_id} onChange={e => setTrackForm(f => ({ ...f, application_id: e.target.value }))} placeholder="APP-2026-XXXXXX" className="input font-mono" /></label>
            <label className="block"><span className="text-sm font-semibold block mb-1">Tracking Code</span><input required value={trackForm.tracking_code} onChange={e => setTrackForm(f => ({ ...f, tracking_code: e.target.value }))} placeholder="8-char code" className="input font-mono" /></label>
            <button className="btn-primary">Check Admission Status</button>
          </form>

          {tracked && (
            <div className="card space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-2xl font-extrabold text-navy">{tracked.student_name}</h2>
                  <p className="text-sm text-navy/75">Application: <code className="font-mono font-bold">{tracked.application_id}</code> · Class {tracked.applying_grade} Section {tracked.assigned_section}</p>
                </div>
                <span className="rounded-full bg-lavender px-3 py-1 text-xs font-bold uppercase text-lavender-600">{tracked.status.replace(/_/g, ' ')}</span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 text-xs">
                {APP_PIPELINE.map(([k, lbl]) => (
                  <div key={k} className={`rounded-xl p-2.5 text-center font-bold border ${tracked.status === k ? 'bg-teal text-white border-teal' : 'bg-mist text-navy/70 border-navy/10'}`}>{lbl}</div>
                ))}
              </div>

              {tracked.admin_notes && (
                <p className="rounded-xl bg-lavender/35 p-3 text-sm text-navy"><strong>Admin Review Note:</strong> {tracked.admin_notes}</p>
              )}

              {tracked.invoice && (
                <div className="rounded-2xl border border-navy/15 bg-mist p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-extrabold text-navy text-lg">Fee Invoice ({tracked.invoice.invoice_number})</h3>
                    <span className="rounded-full bg-teal-50 text-teal-600 px-3 py-0.5 text-xs font-bold uppercase">{tracked.invoice.status.replace(/_/g, ' ')}</span>
                  </div>
                  <p className="text-sm text-navy/80">
                    Base Fee: ₹{tracked.invoice.base_fee} · Concession/Scholarship: -₹{tracked.invoice.concession_amount} · <strong>Net Payable: ₹{tracked.invoice.net_amount}</strong>
                  </p>
                  {tracked.fee_policy_note && <p className="text-xs text-navy/70">Policy Note: {tracked.fee_policy_note}</p>}

                  {tracked.invoice.status === 'pending' && (
                    <button type="button" onClick={() => setPayingInvoice(tracked.invoice)} className="btn-primary text-sm">
                      <CreditCard size={16} /> Pay ₹{tracked.invoice.net_amount} via Secure Gateway
                    </button>
                  )}

                  {(tracked.invoice.status === 'paid_verified' || tracked.invoice.status === 'waived') && (
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="text-xs font-bold text-teal-600 flex items-center gap-1"><Receipt size={14} /> Verified ({tracked.invoice.receipt_number || 'Waived'})</span>
                      <button type="button" onClick={() => openReceipt(tracked.invoice.id)} className="btn-outline !py-1.5 text-xs">
                        <Download size={14} /> Download Receipt
                      </button>
                    </div>
                  )}
                </div>
              )}

              {tracked.credentials_activated && (
                <div className="rounded-xl bg-teal-50 border border-teal/20 p-4 text-sm text-navy space-y-1">
                  <p className="font-bold text-teal-600">Enrollment Complete! Student Account Activated</p>
                  <p>Credentials were dispatched to the registered email/guardian account ({tracked.generated_login_email}). Log in via the <Link to="/login" className="underline font-bold text-teal-600">Login Page</Link>.</p>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {payingInvoice && (
        <GatewayPaymentModal
          invoice={payingInvoice}
          trackingParams={trackForm}
          onVerified={(res) => {
            setPayingInvoice(null)
            setMsg(`Payment verified via gateway! Receipt: ${res.receipt_number}. Admin will complete final enrollment activation.`)
            fetchTracked()
          }}
          onClose={() => setPayingInvoice(null)}
        />
      )}
    </section>
  )
}
