import { useState } from 'react'
import { uploadFile } from '../api.js'

export default function FileField({ kind, accept, label, consent, classRequestId, onDone }) {
  const [busy, setBusy] = useState(false), [err, setErr] = useState(''), [agree, setAgree] = useState(false)
  const pick = async (e) => {
    const f = e.target.files[0]; if (!f) return
    setBusy(true); setErr('')
    try { onDone(await uploadFile(f, { kind, class_request_id: classRequestId, consent_share: agree })) } catch (x) { setErr(x.message) }
    finally { setBusy(false); e.target.value = '' }
  }
  return <div>
    {consent && <label className="flex gap-2 mb-2 text-sm"><input type="checkbox" checked={agree} onChange={e => setAgree(e.target.checked)} className="h-5 w-5 mt-0.5" />
      I consent to SignTeach School Administration verifying this document.</label>}
    <label className="btn-outline cursor-pointer focus-within:ring-4 focus-within:ring-lavender-600/50"><span>{busy ? 'Uploading…' : label}</span>
      <input type="file" accept={accept} onChange={pick} disabled={busy} className="sr-only" /></label>
    {err && <p role="alert" className="text-red-700 text-sm mt-1">{err}</p>}</div>
}
