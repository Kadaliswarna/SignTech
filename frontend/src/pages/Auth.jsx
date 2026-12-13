import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Eye, EyeOff, GraduationCap, KeyRound, ShieldCheck, Users } from 'lucide-react'
import { api } from '../api.js'
import { useAuth } from '../auth.jsx'
import { csv } from '../components/statuses.js'

const DEMO_ACCOUNTS = [
  { role: 'Student', email: 'student.demo@signteach.example', password: 'DemoStudent123!' },
  { role: 'Parent / Guardian', email: 'parent.demo@signteach.example', password: 'DemoParent123!' },
  { role: 'Educator', email: 'educator.demo@signteach.example', password: 'DemoEducator123!' },
  { role: 'Admin', email: 'admin@signteach.example', password: 'DemoAdmin123!' },
]

const Err = ({ m }) => (m ? <p role="alert" className="mb-4 rounded-xl bg-red-50 border border-red-200 text-red-800 p-3 text-sm">{m}</p> : null)
const Ok = ({ m }) => (m ? <p role="status" className="mb-4 rounded-xl bg-teal-50 border border-teal/20 text-teal-600 p-3 text-sm font-semibold">{m}</p> : null)

function Field({ label, ...p }) {
  return (
    <label className="block">
      <span className="block font-semibold text-sm text-navy mb-1">{label}</span>
      <input className="input" {...p} />
    </label>
  )
}

function PasswordField({ label = 'Password', name = 'password', value, onChange, autoComplete = 'current-password', placeholder = '', minLength }) {
  const [show, setShow] = useState(false)
  return (
    <label className="block">
      <span className="block font-semibold text-sm text-navy mb-1">{label}</span>
      <div className="relative">
        <input
          className="input pr-11"
          name={name}
          type={show ? 'text' : 'password'}
          required
          minLength={minLength}
          autoComplete={autoComplete}
          placeholder={placeholder}
          value={value}
          onChange={onChange}
        />
        <button
          type="button"
          onClick={() => setShow(s => !s)}
          aria-label={show ? 'Hide password' : 'Show password'}
          className="absolute inset-y-0 right-0 px-3 flex items-center text-navy/60 hover:text-teal focus:outline-none"
        >
          {show ? <EyeOff size={18} /> : <Eye size={18} />}
        </button>
      </div>
    </label>
  )
}

export function Login() {
  const { login } = useAuth()
  const nav = useNavigate()
  const [params] = useSearchParams()
  const isAdminHint = params.get('portal') === 'admin'
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [remember, setRemember] = useState(true)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (e) => {
    e.preventDefault()
    setErr('')
    setBusy(true)
    try {
      const redirect = await login({ email: email.trim(), password, remember_me: remember })
      nav(redirect)
    } catch (x) {
      setErr(x.message)
    } finally {
      setBusy(false)
    }
  }

  const fillDemo = (acc) => {
    setEmail(acc.email)
    setPassword(acc.password)
    setErr('')
  }

  return (
    <section className="mx-auto max-w-5xl px-5 py-14 grid gap-8 lg:grid-cols-12 items-start">
      <div className="card lg:col-span-7">
        <p className="text-sm font-semibold text-teal-600 mb-1">
          {isAdminHint ? 'Authorized School Administration' : 'SignTeach Portal Login'}
        </p>
        <h1 className="text-3xl font-extrabold text-navy mb-2">
          {isAdminHint ? 'Authorized Admin Login' : 'Log in to SignTeach'}
        </h1>
        <p className="text-xs text-navy/70 mb-5">
          Students and Educators receive login credentials after Admin admission enrollment or formal appointment. Parents can register or log in below.
        </p>
        <form onSubmit={submit} className="space-y-4">
          <Err m={err} />
          <Field
            label="Email address"
            name="email"
            type="email"
            required
            autoComplete="email"
            placeholder="you@example.com"
            value={email}
            onChange={e => setEmail(e.target.value)}
          />
          <PasswordField
            value={password}
            onChange={e => setPassword(e.target.value)}
            autoComplete="current-password"
          />

          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <label className="inline-flex items-center gap-2 cursor-pointer font-medium text-navy/80">
              <input
                type="checkbox"
                checked={remember}
                onChange={e => setRemember(e.target.checked)}
                className="h-4 w-4 accent-teal"
              />
              <span>Remember me</span>
            </label>
            <Link to="/forgot-password" className="font-semibold text-teal-600 hover:underline">
              Forgot password?
            </Link>
          </div>

          <button className="btn-primary w-full" disabled={busy}>
            {busy ? 'Signing in…' : 'Login'}
          </button>
        </form>
        <div className="mt-6 text-sm text-navy/75 space-y-1">
          <p>Applying for admission? <Link className="underline font-semibold text-teal-600" to="/admissions">Student &amp; Parent Admissions</Link></p>
          <p>Want to teach ISL? <Link className="underline font-semibold text-teal-600" to="/apply-educator">Educator Recruitment Application</Link></p>
          <p>Parent / Guardian? <Link className="underline font-semibold text-teal-600" to="/register?role=parent">Register a Parent Account</Link></p>
        </div>
      </div>

      <aside className="card lg:col-span-5 bg-lavender/35 border-lavender">
        <div className="flex items-center gap-2 text-navy font-extrabold text-lg mb-2">
          <ShieldCheck className="text-teal" size={20} />
          <h2>Demo Accounts (Evaluation)</h2>
        </div>
        <p className="text-sm text-navy/75 mb-4">
          Judges can use these clearly labelled sample accounts (stored in the database after running the seed migration) to test all three role dashboards.
        </p>
        <ul className="space-y-3">
          {DEMO_ACCOUNTS.map(acc => (
            <li key={acc.role} className="rounded-xl bg-white p-3.5 border border-navy/10 text-sm">
              <div className="flex items-center justify-between gap-2 mb-1">
                <span className="font-bold text-navy">{acc.role} Demo</span>
                <span className="rounded-full bg-lavender px-2 py-0.5 text-[11px] font-bold text-lavender-600">Demo</span>
              </div>
              <p className="text-navy/75 break-all">Email: <code className="font-mono text-xs">{acc.email}</code></p>
              <p className="text-navy/75">Password: <code className="font-mono text-xs">{acc.password}</code></p>
              <button
                type="button"
                onClick={() => fillDemo(acc)}
                className="btn-outline !py-1.5 !px-3 text-xs mt-2.5 w-full"
              >
                Use {acc.role} demo credentials
              </button>
            </li>
          ))}
        </ul>
      </aside>
    </section>
  )
}

export function Register() {
  const { register } = useAuth()
  const nav = useNavigate()
  const [params] = useSearchParams()
  const [role, setRole] = useState(params.get('role') === 'parent' ? 'parent' : 'student')
  const [password, setPassword] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (e) => {
    e.preventDefault()
    setErr('')
    setBusy(true)
    const f = Object.fromEntries(new FormData(e.target))
    try {
      const payload = role === 'student'
        ? {
            role: 'student',
            full_name: f.full_name,
            email: f.email.trim(),
            password,
            dob: f.dob || null,
            parent_consent: true,
            parent_name: f.parent_name,
            parent_contact: f.parent_contact,
            applying_grade: Number(f.applying_grade) || 1,
            previous_school: f.previous_school || null,
          }
        : {
            role: 'parent',
            full_name: f.full_name,
            email: f.email.trim(),
            phone: f.phone || null,
            location: f.location || null,
            address: f.address || null,
            relationship: f.relationship || 'Parent / Guardian',
            password,
          }
      const redirect = await register(payload)
      nav(redirect)
    } catch (x) {
      setErr(x.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="mx-auto max-w-3xl px-5 py-14 space-y-6">
      <div className="card">
        <div className="flex items-center gap-2 text-sm font-semibold text-teal-600 mb-1">
          <GraduationCap size={18} /> SignTeach Registration
        </div>
        <h1 className="text-3xl font-extrabold text-navy mb-2">Create Your SignTeach Account</h1>
        <p className="text-navy/70 mb-5 text-sm">
          Students register for class &amp; section allocation (`Pending Allocation` until approved by Admin). Parents register to manage child enrollments and fees.
        </p>

        <div className="grid gap-3 sm:grid-cols-2 mb-6" role="radiogroup" aria-label="Account type">
          {[
            ['student', 'Student Registration', 'Enroll in Classes 1–10 (Pending Allocation)', GraduationCap],
            ['parent', 'Parent / Guardian Account', 'Add children, pay fees & monitor progress', Users],
          ].map(([id, lbl, desc, Icon]) => (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={role === id}
              onClick={() => { setRole(id); setErr('') }}
              className={`text-left rounded-2xl border-2 p-4 transition ${role === id ? 'border-teal bg-teal-50/70' : 'border-navy/10 bg-white hover:border-navy/30'}`}
            >
              <Icon className={role === id ? 'text-teal mb-1.5' : 'text-navy/60 mb-1.5'} size={20} />
              <p className="font-bold text-navy text-sm">{lbl}</p>
              <p className="text-xs text-navy/65">{desc}</p>
            </button>
          ))}
        </div>

        <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2"><Err m={err} /></div>
          <Field label="Full Name" name="full_name" required minLength={2} placeholder="Full name" />
          <Field label="Email" name="email" type="email" required autoComplete="email" placeholder="you@example.com" />

          <div className="sm:col-span-2">
            <PasswordField
              label="Password (min 8 characters)"
              minLength={8}
              value={password}
              onChange={e => setPassword(e.target.value)}
              autoComplete="new-password"
              placeholder="At least 8 characters"
            />
          </div>

          {role === 'student' ? (
            <>
              <Field label="Date of Birth" name="dob" type="date" required />
              <label className="block">
                <span className="block font-semibold text-sm text-navy mb-1">Current Class (1–10)</span>
                <select name="applying_grade" defaultValue="8" required className="input">
                  {[1,2,3,4,5,6,7,8,9,10].map(g => <option key={g} value={g}>Class {g}</option>)}
                </select>
              </label>
              <Field label="Parent / Guardian Name" name="parent_name" required placeholder="Guardian full name" />
              <Field label="Parent / Guardian Contact" name="parent_contact" required placeholder="Phone or email" />
              <div className="sm:col-span-2">
                <Field label="Previous School (optional)" name="previous_school" placeholder="Optional previous school name" />
              </div>
            </>
          ) : (
            <>
              <Field label="Phone number" name="phone" required placeholder="+91 98765 43210" />
              <Field label="Relationship to Child" name="relationship" required defaultValue="Mother / Father / Guardian" />
              <Field label="City / State" name="location" required placeholder="e.g. Bengaluru, Karnataka" />
              <Field label="Residential Address" name="address" required placeholder="Full address" />
            </>
          )}

          <div className="sm:col-span-2 pt-2">
            <button className="btn-primary w-full" disabled={busy}>
              {busy ? 'Creating Account…' : role === 'student' ? 'Register Student Account' : 'Create Parent / Guardian Account'}
            </button>
          </div>
        </form>

        <div className="mt-6 pt-5 border-t border-navy/10 text-sm text-navy/75 flex flex-wrap gap-4 justify-between">
          <span>Already have an account? <Link className="underline font-semibold text-teal-600" to="/login">Login</Link></span>
          <span>Formal Admission &amp; Fee Payment: <Link className="underline font-semibold text-teal-600" to="/admissions">Admissions</Link> · <Link className="underline font-semibold text-teal-600" to="/apply-educator">Educator Application</Link></span>
        </div>
      </div>
    </section>
  )
}

export function ForgotPassword() {
  const [email, setEmail] = useState('')
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (e) => {
    e.preventDefault()
    setMsg('')
    setErr('')
    setBusy(true)
    try {
      const res = await api('/auth/forgot-password', { method: 'POST', body: { email: email.trim() } })
      setMsg(res.message || 'If an account exists for that email, a reset link has been sent.')
    } catch (x) {
      setErr(x.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="mx-auto max-w-md px-5 py-16">
      <div className="card">
        <KeyRound className="text-teal mb-3" size={28} />
        <h1 className="text-2xl font-extrabold text-navy mb-2">Forgot password</h1>
        <p className="text-sm text-navy/75 mb-5">Enter your registered email and we will send a link to reset your password.</p>
        <form onSubmit={submit} className="space-y-4">
          <Err m={err} />
          <Ok m={msg} />
          <Field
            label="Email address"
            name="email"
            type="email"
            required
            value={email}
            onChange={e => setEmail(e.target.value)}
            placeholder="you@example.com"
          />
          <button className="btn-primary w-full" disabled={busy}>
            {busy ? 'Sending link…' : 'Send reset link'}
          </button>
        </form>
        <p className="mt-5 text-sm">
          Remembered it? <Link to="/login" className="underline font-semibold text-teal-600">Back to login</Link>
        </p>
      </div>
    </section>
  )
}

export function ResetPassword() {
  const [params] = useSearchParams()
  const nav = useNavigate()
  const [token, setToken] = useState(params.get('token') || '')
  const [pw, setPw] = useState('')
  const [confirm, setConfirm] = useState('')
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (e) => {
    e.preventDefault()
    setMsg('')
    setErr('')
    if (pw !== confirm) {
      setErr('Passwords do not match.')
      return
    }
    setBusy(true)
    try {
      await api('/auth/reset-password', { method: 'POST', body: { token: token.trim(), new_password: pw } })
      setMsg('Password updated. Redirecting to login…')
      setTimeout(() => nav('/login'), 1200)
    } catch (x) {
      setErr(x.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="mx-auto max-w-md px-5 py-16">
      <div className="card">
        <KeyRound className="text-teal mb-3" size={28} />
        <h1 className="text-2xl font-extrabold text-navy mb-2">Reset password</h1>
        <p className="text-sm text-navy/75 mb-5">Choose a new password for your SignTeach account.</p>
        <form onSubmit={submit} className="space-y-4">
          <Err m={err} />
          <Ok m={msg} />
          {!params.get('token') && (
            <Field label="Reset token" value={token} onChange={e => setToken(e.target.value)} required placeholder="Paste reset token" />
          )}
          <PasswordField
            label="New password (min 8 characters)"
            minLength={8}
            value={pw}
            onChange={e => setPw(e.target.value)}
            autoComplete="new-password"
          />
          <PasswordField
            label="Confirm new password"
            name="confirm"
            minLength={8}
            value={confirm}
            onChange={e => setConfirm(e.target.value)}
            autoComplete="new-password"
          />
          <button className="btn-primary w-full" disabled={busy}>
            {busy ? 'Updating…' : 'Reset password'}
          </button>
        </form>
      </div>
    </section>
  )
}
