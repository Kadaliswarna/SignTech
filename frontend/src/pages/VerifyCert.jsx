import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Camera, CheckCircle2, QrCode, Search, ShieldAlert, XCircle } from 'lucide-react'
import { api } from '../api.js'

export default function VerifyCert() {
  const { certCode } = useParams()
  const nav = useNavigate()
  const videoRef = useRef(null)
  const [code, setCode] = useState(certCode || '')
  const [result, setResult] = useState(null)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [scanning, setScanning] = useState(false)

  const verify = async (targetCode) => {
    const clean = (targetCode || '').trim()
    if (!clean) return
    setErr('')
    setResult(null)
    setBusy(true)
    try {
      const data = await api(`/public/verify/${encodeURIComponent(clean)}`)
      setResult(data)
    } catch (e) {
      setErr(e.message)
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => {
    if (certCode) {
      setCode(certCode)
      verify(certCode)
    }
  }, [certCode])

  useEffect(() => {
    if (!scanning) return
    let stream = null
    let timer = null
    let cancelled = false

    const startScan = async () => {
      if (!('BarcodeDetector' in window)) {
        setErr('Camera QR scanning is not supported in this browser. Please enter the certificate code manually.')
        setScanning(false)
        return
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } })
        if (videoRef.current) videoRef.current.srcObject = stream
        const detector = new window.BarcodeDetector({ formats: ['qr_code'] })
        timer = setInterval(async () => {
          if (cancelled || !videoRef.current) return
          try {
            const codes = await detector.detect(videoRef.current)
            if (codes.length > 0) {
              const raw = codes[0].rawValue || ''
              const extracted = raw.includes('/verify/') ? raw.split('/verify/').pop() : raw
              setScanning(false)
              setCode(extracted)
              nav(`/verify/${encodeURIComponent(extracted)}`)
            }
          } catch {
            // ignore frame detection errors
          }
        }, 500)
      } catch {
        setErr('Camera access denied or unavailable. Please enter the certificate code manually.')
        setScanning(false)
      }
    }

    startScan()
    return () => {
      cancelled = true
      if (timer) clearInterval(timer)
      stream?.getTracks().forEach(t => t.stop())
    }
  }, [scanning, nav])

  const submit = (e) => {
    e.preventDefault()
    const clean = code.trim()
    if (!clean) return
    nav(`/verify/${encodeURIComponent(clean)}`)
  }

  return (
    <section className="mx-auto max-w-3xl px-5 py-14 space-y-6">
      <div className="card">
        <div className="flex items-center gap-3 mb-2">
          <div className="h-12 w-12 rounded-2xl bg-teal-50 text-teal grid place-items-center">
            <QrCode size={26} />
          </div>
          <div>
            <h1 className="text-3xl font-extrabold text-navy">Public Certificate Verification</h1>
            <p className="text-sm text-navy/70">Verify SignTeach course certificates by QR code or certificate ID — no login required.</p>
          </div>
        </div>

        <form onSubmit={submit} className="mt-5 flex flex-wrap gap-3">
          <label className="flex-1 min-w-[220px]">
            <span className="sr-only">Certificate code</span>
            <input
              value={code}
              onChange={e => setCode(e.target.value)}
              placeholder="Enter code (e.g. ST-000000-AB12CD)"
              className="input"
              required
            />
          </label>
          <button className="btn-primary !px-6" disabled={busy}>
            <Search size={18} /> {busy ? 'Checking…' : 'Verify'}
          </button>
          <button type="button" onClick={() => setScanning(s => !s)} className="btn-outline !px-4">
            <Camera size={18} /> {scanning ? 'Stop Camera' : 'Scan QR'}
          </button>
        </form>

        {scanning && (
          <div className="mt-4 rounded-2xl overflow-hidden bg-black border border-navy/15">
            <video ref={videoRef} autoPlay playsInline muted className="w-full max-h-72 object-cover" />
            <p className="text-center text-white text-xs py-2 bg-navy">Point your camera at a SignTeach Certificate QR code</p>
          </div>
        )}
      </div>

      {err && (
        <div role="alert" className="card border-red-200 bg-red-50 text-red-800 flex items-center gap-3">
          <XCircle size={24} className="shrink-0" />
          <div>
            <p className="font-bold">Verification failed</p>
            <p className="text-sm">{err}</p>
          </div>
        </div>
      )}

      {result && (
        <div className={`card border-2 ${result.status === 'active' && result.onchain?.valid !== false ? 'border-teal' : 'border-red-400'}`}>
          <div className="flex items-center gap-3 mb-4">
            {result.status === 'active' && !result.onchain?.revoked ? (
              <CheckCircle2 size={30} className="text-teal shrink-0" />
            ) : (
              <ShieldAlert size={30} className="text-red-600 shrink-0" />
            )}
            <div>
              <p className="text-xl font-extrabold text-navy">
                {result.status === 'active' && !result.onchain?.revoked ? 'Valid & Active Certificate' : 'Certificate Revoked'}
              </p>
              <p className="text-sm text-navy/70">Code: <code className="font-mono">{result.cert_code}</code></p>
            </div>
          </div>

          <dl className="grid gap-3 sm:grid-cols-2 text-sm border-t border-navy/10 pt-4">
            <div><dt className="font-semibold text-navy">Recipient</dt><dd>{result.student_name}</dd></div>
            <div><dt className="font-semibold text-navy">Course</dt><dd>{result.course_title} (Class {result.grade} · {result.subject})</dd></div>
            <div><dt className="font-semibold text-navy">Issued on</dt><dd>{new Date(result.issued_at).toLocaleString()}</dd></div>
            <div><dt className="font-semibold text-navy">Database status</dt><dd className="capitalize font-semibold">{result.status}</dd></div>
            <div className="sm:col-span-2">
              <dt className="font-semibold text-navy">On-chain certificate hash (no names, marks, or documents on-chain)</dt>
              <dd className="font-mono text-xs break-all bg-mist p-2 rounded-lg mt-1">{result.cert_hash}</dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="font-semibold text-navy">Blockchain Registry Check</dt>
              <dd className="text-xs mt-1">
                {result.onchain?.connected === false
                  ? 'Hardhat blockchain bridge offline — showing off-chain record only.'
                  : `Exists on-chain: ${String(result.onchain?.exists)} · Revoked: ${String(result.onchain?.revoked)} · Issue Tx: ${result.issue_tx_hash || 'N/A'}`}
              </dd>
            </div>
          </dl>
        </div>
      )}
    </section>
  )
}
