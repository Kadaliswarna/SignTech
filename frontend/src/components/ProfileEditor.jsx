import { useEffect, useState } from 'react'
import { BadgeCheck, ShieldAlert } from 'lucide-react'
import { api } from '../api.js'
import { useAuth } from '../auth.jsx'
import { csv } from './statuses.js'

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const SUBJECT_SUGGESTIONS = ['Maths', 'Science', 'Mathematics', 'Physics', 'Chemistry', 'Biology', 'Computer Science', 'English', 'Sign Language']
const SIGN_LANGUAGES = ['ISL', 'ASL', 'BSL', 'Auslan', 'LSF']
const ISL_LEVELS = ['Native / Fluent', 'Advanced (RCI Certified)', 'Intermediate', 'Conversational']
const CURRENCIES = ['INR', 'USD', 'EUR', 'GBP']

const toggleToken = (current, token) => {
  const list = csv(current)
  const exists = list.some(x => x.toLowerCase() === token.toLowerCase())
  const next = exists ? list.filter(x => x.toLowerCase() !== token.toLowerCase()) : [...list, token]
  return next.join(', ')
}

export default function ProfileEditor({ onSaved }) {
  const { refreshUser } = useAuth()
  const [p, setP] = useState(null)
  const [subjectsText, setSubjectsText] = useState('')
  const [signText, setSignText] = useState('')
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    api('/educator/profile')
      .then(data => {
        setP(data)
        setSubjectsText((data.subjects || []).join(', '))
        setSignText(data.sign_language || '')
      })
      .catch(e => setErr(e.message))
  }, [])

  if (!p) return err ? <p role="alert" className="text-red-700">{err}</p> : <p>Loading…</p>

  const save = async (ev) => {
    ev.preventDefault()
    setMsg('')
    setErr('')
    setSaving(true)
    const f = new FormData(ev.target)
    const g = k => f.get(k)
    const rawFee = String(g('hourly_fee') || '').trim()
    try {
      await api('/educator/profile', {
        method: 'PUT',
        body: {
          full_name: g('full_name') || null,
          phone: g('phone') || null,
          headline: g('headline') || null,
          bio: g('bio') || null,
          location: g('location') || null,
          qualifications: csv(g('qualifications')),
          experience_years: +g('experience_years') || 0,
          subjects: csv(subjectsText),
          sign_language: signText.trim() || null,
          isl_level: g('isl_level') || null,
          spoken_languages: csv(g('spoken_languages')),
          previous_experience: g('previous_experience') || null,
          intro_video_url: g('intro_video_url') || null,
          teaching_mode: g('teaching_mode'),
          availability: f.getAll('availability'),
          time_slots: g('time_slots') || null,
          hourly_fee: rawFee === '' ? null : Math.max(0, parseInt(rawFee, 10) || 0),
          currency: g('currency') || 'INR',
        },
      })
      await refreshUser()
      onSaved?.()
      setMsg('Educator profile saved.')
    } catch (e) {
      setErr(e.message)
    } finally {
      setSaving(false)
    }
  }

  const L = ({ t, children }) => (
    <label className="block">
      <span className="block font-semibold text-sm mb-1 text-navy">{t}</span>
      {children}
    </label>
  )

  const selectedSubjects = csv(subjectsText).map(s => s.toLowerCase())
  const selectedSigns = csv(signText).map(s => s.toLowerCase())

  return (
    <form onSubmit={save} className="card grid gap-4 md:grid-cols-2">
      <div className="md:col-span-2 flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-navy/10">
        <div>
          <h3 className="text-xl font-bold text-navy">Professional Educator Profile</h3>
          <p className="text-sm text-navy/65">Keep your qualifications, ISL proficiency, and schedule up to date.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
          <span className={`inline-flex items-center gap-1 rounded-full px-3 py-1 capitalize ${p.verification === 'verified' ? 'bg-teal-50 text-teal-600' : 'bg-lavender text-lavender-600'}`}>
            {p.verification === 'verified' ? <BadgeCheck size={14} /> : <ShieldAlert size={14} />}
            Profile: {p.verification}
          </span>
          <span className={`inline-flex items-center gap-1 rounded-full px-3 py-1 ${p.school_approved ? 'bg-teal-50 text-teal-600' : 'bg-mist text-navy/70'}`}>
            {p.school_approved ? 'School Approved' : 'School Pending'}
          </span>
        </div>
      </div>

      <L t="Full name">
        <input name="full_name" required minLength={2} defaultValue={p.full_name || ''} className="input" />
      </L>
      <L t="Email address">
        <input value={p.email || ''} disabled className="input bg-mist text-navy/70 cursor-not-allowed" />
      </L>

      <L t="Phone number">
        <input name="phone" defaultValue={p.phone || ''} className="input" placeholder="e.g. +91-98450-12345" />
      </L>
      <L t="Location">
        <input name="location" defaultValue={p.location || ''} className="input" placeholder="City, State" />
      </L>

      <div className="md:col-span-2">
        <L t="Professional headline">
          <input name="headline" defaultValue={p.headline || ''} className="input" placeholder="e.g. Senior Mathematics & ISL Educator, 8 years' experience" />
        </L>
      </div>
      <div className="md:col-span-2">
        <L t="About me">
          <textarea name="bio" rows="3" defaultValue={p.bio || ''} className="input" placeholder="Describe your teaching philosophy, visual methods, and inclusive classroom approach." />
        </L>
      </div>

      <L t="Educational qualifications (comma separated)">
        <input name="qualifications" defaultValue={(p.qualifications || []).join(', ')} className="input" placeholder="e.g. M.Sc. Mathematics, B.Ed Special Education" />
      </L>
      <L t="Teaching experience (years)">
        <input name="experience_years" type="number" min="0" max="60" defaultValue={p.experience_years} className="input" />
      </L>

      <div className="md:col-span-2">
        <L t="Previous teaching experience">
          <textarea name="previous_experience" rows="2" defaultValue={p.previous_experience || ''} className="input" placeholder="List schools, colleges, or programs where you taught Deaf and non-speaking learners." />
        </L>
      </div>

      <div className="md:col-span-2">
        <L t="Teaching subjects (select or type comma separated)">
          <input
            value={subjectsText}
            onChange={e => setSubjectsText(e.target.value)}
            className="input"
            placeholder="e.g. Maths, Science"
          />
        </L>
        <div className="mt-2 flex flex-wrap gap-2">
          {SUBJECT_SUGGESTIONS.map(s => {
            const active = selectedSubjects.includes(s.toLowerCase())
            return (
              <button
                key={s}
                type="button"
                onClick={() => setSubjectsText(prev => toggleToken(prev, s))}
                aria-pressed={active}
                className={`rounded-full px-3 py-1 text-xs font-semibold border transition ${active ? 'bg-teal text-white border-teal' : 'bg-mist text-navy/80 border-navy/10 hover:border-teal'}`}
              >
                {active ? '✓ ' : '+ '}{s}
              </button>
            )
          })}
        </div>
      </div>

      <div>
        <L t="Sign languages used">
          <input value={signText} onChange={e => setSignText(e.target.value)} className="input" placeholder="e.g. ISL, ASL" />
        </L>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {SIGN_LANGUAGES.map(s => {
            const active = selectedSigns.includes(s.toLowerCase())
            return (
              <button
                key={s}
                type="button"
                onClick={() => setSignText(prev => toggleToken(prev, s))}
                aria-pressed={active}
                className={`rounded-full px-2.5 py-1 text-xs font-semibold border transition ${active ? 'bg-teal text-white border-teal' : 'bg-mist text-navy/80 border-navy/10 hover:border-teal'}`}
              >
                {s}
              </button>
            )
          })}
        </div>
      </div>

      <L t="ISL proficiency level">
        <select name="isl_level" defaultValue={p.isl_level || ''} className="input">
          <option value="">Select proficiency level</option>
          {ISL_LEVELS.map(lv => <option key={lv} value={lv}>{lv}</option>)}
        </select>
      </L>

      <L t="Languages known (comma separated)">
        <input name="spoken_languages" defaultValue={(p.spoken_languages || []).join(', ')} className="input" placeholder="e.g. English, Hindi, Kannada" />
      </L>

      <L t="Teaching mode">
        <select name="teaching_mode" defaultValue={p.teaching_mode} className="input">
          <option value="both">Online &amp; offline</option>
          <option value="online">Online</option>
          <option value="offline">Offline</option>
        </select>
      </L>

      <div>
        <L t="Hourly teaching fee">
          <div className="flex gap-2">
            <select name="currency" defaultValue={p.currency || 'INR'} aria-label="Currency" className="input !w-28 shrink-0">
              {CURRENCIES.map(c => <option key={c} value={c}>{c}</option>)}
            </select>
            <input name="hourly_fee" type="number" min="0" max="100000" defaultValue={p.hourly_fee ?? ''} className="input" placeholder="e.g. 800" />
          </div>
        </L>
      </div>

      <L t="Available time slots">
        <input name="time_slots" defaultValue={p.time_slots || ''} className="input" placeholder="e.g. 9:00 AM – 12:00 PM, 5:00 PM – 7:30 PM" />
      </L>

      <div className="md:col-span-2">
        <L t="Introduction video in Indian Sign Language (URL or upload below)">
          <input name="intro_video_url" defaultValue={p.intro_video_url || ''} className="input" placeholder="https://... or upload MP4/WebM in the ISL Introduction Video card below" />
        </L>
      </div>

      <fieldset className="md:col-span-2">
        <legend className="font-semibold text-sm text-navy mb-2">Availability days</legend>
        <div className="flex flex-wrap gap-3">
          {DAYS.map(d => (
            <label key={d} className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" name="availability" value={d} defaultChecked={(p.availability || []).includes(d)} className="h-5 w-5 accent-teal" />
              {d}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="md:col-span-2 flex flex-wrap items-center gap-4 pt-2">
        <button className="btn-primary" disabled={saving}>{saving ? 'Saving…' : 'Save profile'}</button>
        {msg && <span role="status" className="text-teal-600 font-semibold">{msg}</span>}
        {err && <span role="alert" className="text-red-700">{err}</span>}
      </div>
    </form>
  )
}
