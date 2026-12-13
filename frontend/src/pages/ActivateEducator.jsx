import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { KeyRound, ShieldCheck } from 'lucide-react'
import { api, setToken } from '../api.js'
import { useAuth } from '../auth.jsx'

export default function ActivateEducator() {
  const [params] = useSearchParams()
  const nav = useNavigate()
  const { refreshUser } = useAuth()
  const [token, setTokenVal] = useState(params.get('token') || '')
  const [pw, setPw] = useState('')
  const [confirm, setConfirm] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (e) => {
    e.preventDefault()
    setErr('')
    if (pw !== confirm) {
      setErr('Passwords do not match.')
      return
    }
    setBusy(true)
    try {
      const res = await api('/public/activate-educator', {
        method: 'POST',
        body: { token: token.trim(), new_password: pw },
      })
      setToken(res.token, true)
      await refreshUser()
      nav(res.redirect || '/educator')
    } catch (x) {
      setErr(x.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="mx-auto max-w-lg px-5 py-16">
      <form onSubmit={submit} className="card space-y-4">
        <div className="flex items-center gap-2 text-teal-600 font-bold text-sm">
          <ShieldCheck size={18} /> Appointed Educator Activation
        </div>
        <h1 className="text-3xl font-extrabold text-navy">Activate Your Educator Account</h1>
        <p className="text-sm text-navy/75">
          SignTeach Admin has appointed you to faculty. Set your permanent password below to activate your account and enter the Educator Portal.
        </p>
        {err && <p role="alert" className="rounded-xl bg-red-50 border border-red-200 text-red-700 p-3 text-sm">{err}</p>}
        <label className="block">
          <span className="text-sm font-semibold block mb-1">Activation Token</span>
          <input value={token} onChange={e => setTokenVal(e.target.value)} required className="input font-mono text-xs" placeholder="Paste activation token" />
        </label>
        <label className="block">
          <span className="text-sm font-semibold block mb-1">Create Password (min 8 characters)</span>
          <input type="password" value={pw} onChange={e => setPw(e.target.value)} required minLength={8} className="input" />
        </label>
        <label className="block">
          <span className="text-sm font-semibold block mb-1">Confirm Password</span>
          <input type="password" value={confirm} onChange={e => setConfirm(e.target.value)} required minLength={8} className="input" />
        </label>
        <button className="btn-primary w-full" disabled={busy}>
          <KeyRound size={16} /> {busy ? 'Activating…' : 'Set Password & Activate Account'}
        </button>
      </form>
    </section>
  )
}
