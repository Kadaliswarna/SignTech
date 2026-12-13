import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Mail, MapPin, MessageSquare, Phone } from 'lucide-react'
import { api } from '../api.js'

export default function Contact() {
  const [ok, setOk] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (e) => {
    e.preventDefault()
    setOk('')
    setErr('')
    setBusy(true)
    const f = Object.fromEntries(new FormData(e.target))
    try {
      await api('/public/contact', {
        method: 'POST',
        body: {
          name: f.name,
          email: f.email,
          role_interest: f.role_interest,
          subject: f.subject,
          message: f.message,
        },
      })
      setOk('Your inquiry has been received by the SignTeach Admissions & Support team.')
      e.target.reset()
    } catch (x) {
      setErr(x.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="mx-auto max-w-6xl px-5 py-14 grid gap-8 lg:grid-cols-12 items-start">
      <div className="lg:col-span-5 space-y-5">
        <p className="text-sm font-bold text-teal-600">Get in Touch</p>
        <h1 className="text-4xl font-extrabold text-navy">Contact SignTeach Online School</h1>
        <p className="text-navy/75 leading-relaxed">
          Have questions about student admissions, parent enrollment, fee waivers, scholarships, or teaching in Indian Sign Language? Message our team directly.
        </p>

        <div className="card space-y-3 text-sm">
          <p className="flex items-center gap-2.5"><Mail className="text-teal" size={18} /> <strong>Admissions &amp; Helpdesk:</strong> admissions@signteach.example</p>
          <p className="flex items-center gap-2.5"><Phone className="text-teal" size={18} /> <strong>WhatsApp / Text Relay:</strong> +91 80 4567 8900</p>
          <p className="flex items-center gap-2.5"><MapPin className="text-teal" size={18} /> <strong>Campus Hub:</strong> Bengaluru, India (100% Online Live School)</p>
        </div>

        <div className="flex flex-wrap gap-3">
          <Link to="/admissions" className="btn-primary text-sm">Go to Admissions</Link>
          <Link to="/apply-educator" className="btn-outline text-sm">Apply as Educator</Link>
        </div>
      </div>

      <form onSubmit={submit} className="card lg:col-span-7 space-y-4">
        <h2 className="text-2xl font-bold text-navy flex items-center gap-2"><MessageSquare className="text-teal" /> Send Us a Message</h2>
        {ok && <p role="status" className="rounded-xl bg-teal-50 border border-teal/20 text-teal-600 p-3 text-sm font-semibold">{ok}</p>}
        {err && <p role="alert" className="rounded-xl bg-red-50 border border-red-200 text-red-700 p-3 text-sm">{err}</p>}
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block"><span className="text-sm font-semibold block mb-1">Your Name</span><input name="name" required minLength={2} className="input" /></label>
          <label className="block"><span className="text-sm font-semibold block mb-1">Email Address</span><input name="email" type="email" required className="input" /></label>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block"><span className="text-sm font-semibold block mb-1">Inquiry Regarding</span>
            <select name="role_interest" className="input">
              <option value="Student Admission">Student Admission (Class 1–10)</option>
              <option value="Parent / Guardian Enrollment">Parent / Guardian Enrollment</option>
              <option value="Fee Waiver / Scholarship">Fee Waiver / Scholarship</option>
              <option value="Educator Recruitment">Educator Recruitment</option>
              <option value="General Support">General Support</option>
            </select>
          </label>
          <label className="block"><span className="text-sm font-semibold block mb-1">Subject</span><input name="subject" required minLength={3} className="input" /></label>
        </div>
        <label className="block"><span className="text-sm font-semibold block mb-1">Message</span><textarea name="message" required minLength={5} rows="4" className="input" /></label>
        <button className="btn-primary w-full" disabled={busy}>{busy ? 'Sending…' : 'Send Inquiry'}</button>
      </form>
    </section>
  )
}
