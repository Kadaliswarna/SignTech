import { useState } from 'react'
import { KeyRound, ShieldCheck } from 'lucide-react'
import { api, setToken } from '../api.js'
import { useAuth } from '../auth.jsx'

export default function ForcePasswordChange() {
  const { user, refreshUser, logout } = useAuth()
  const [cur, setCur] = useState('')
  const [pw, setPw] = useState('')
  const [confirm, setConfirm] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (e) => {
    e.preventDefault()
    setErr('')
    if (pw !== confirm) {
      setErr('New passwords do not match.')
      return
    }
    setBusy(true)
    try {
      const res = await api('/auth/change-password', {
        method: 'POST',
        body: { current_password: cur, new_password: pw },
      })
      if (res?.token) setToken(res.token, true)
      await refreshUser()
    } catch (x) {
      setErr(x.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="mx-auto max-w-lg px-5 py-16">
      <form onSubmit={submit} className="card space-y-4 border-2 border-teal">
        <div className="flex items-center gap-2 text-teal-600 font-bold text-sm">
          <ShieldCheck size={18} /> First-Login Security Verification
        </div>
        <h1 className="text-2xl font-extrabold text-navy">Change Your Temporary Password</h1>
        <p className="text-sm text-navy/75">
          Welcome, <strong>{user?.full_name}</strong>. For your security, you must set a new personal password before accessing your SignTeach dashboard.
        </p>
        {err && <p role="alert" className="rounded-xl bg-red-50 border border-red-200 text-red-700 p-3 text-sm">{err}</p>}
        <label className="block">
          <span className="text-sm font-semibold block mb-1">Temporary / Current Password</span>
          <input type="password" required value={cur} onChange={e => setCur(e.target.value)} className="input" />
        </label>
        <label className="block">
          <span className="text-sm font-semibold block mb-1">New Password (min 8 characters)</span>
          <input type="password" required minLength={8} value={pw} onChange={e => setPw(e.target.value)} className="input" />
        </label>
        <label className="block">
          <span className="text-sm font-semibold block mb-1">Confirm New Password</span>
          <input type="password" required minLength={8} value={confirm} onChange={e => setConfirm(e.target.value)} className="input" />
        </label>
        <div className="flex gap-3">
          <button className="btn-primary flex-1" disabled={busy}><KeyRound size={16} /> {busy ? 'Updating…' : 'Save New Password & Continue'}</button>
          <button type="button" onClick={logout} className="btn-outline">Log out</button>
        </div>
      </form>
    </section>
  )
}
