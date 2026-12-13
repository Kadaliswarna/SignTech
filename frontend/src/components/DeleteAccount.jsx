import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '../api.js'
import { useAuth } from '../auth.jsx'

export default function DeleteAccount() {
  const { logout } = useAuth(), nav = useNavigate()
  const [open, setOpen] = useState(false), [err, setErr] = useState(''), [busy, setBusy] = useState(false)
  const go = async (e) => { e.preventDefault(); setErr(''); setBusy(true)
    try { await api('/auth/me', { method: 'DELETE', body: { password: new FormData(e.target).get('password') } }); logout(); nav('/') } catch (x) { setErr(x.message) } finally { setBusy(false) } }
  return <div className="card mt-14 border-red-200"><h2 className="text-xl font-bold">Delete account</h2>
    <p className="text-navy/70 mt-1">This permanently removes your profile, applications, class history and uploaded files. It cannot be undone.</p>
    {!open ? <button className="btn-outline mt-4" onClick={() => setOpen(true)} aria-expanded="false">Delete my account…</button> :
      <form onSubmit={go} className="mt-4 max-w-sm space-y-3">{err && <p role="alert" className="text-red-700">{err}</p>}
        <label className="block"><span className="font-semibold">Confirm with your password</span><input name="password" type="password" required className="input" autoComplete="current-password" /></label>
        <div className="flex gap-2"><button className="btn bg-red-600 text-white" disabled={busy}>{busy ? 'Deleting…' : 'Delete permanently'}</button><button type="button" className="btn-outline" onClick={() => setOpen(false)}>Cancel</button></div></form>}</div>
}
