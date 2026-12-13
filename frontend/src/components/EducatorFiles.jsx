import { useEffect, useState } from 'react'
import { api, openFile } from '../api.js'
import { useAuth } from '../auth.jsx'
import FileField from './FileField.jsx'

const IMG = 'image/png,image/jpeg'
const MEDIA = 'video/mp4,video/webm,application/pdf,image/png,image/jpeg'
const SECTIONS = [
  ['avatar', 'Profile photograph', IMG + ',image/webp', 'Upload photo', false, 'PNG, JPG or WebP, up to 2 MB. Shown on your educator profile card.'],
  ['intro_video', 'Introduction video in Indian Sign Language', 'video/mp4,video/webm', 'Upload ISL intro video', false, 'MP4 or WebM video, up to 25 MB. Introduce yourself to Deaf learners in ISL.'],
  ['certificate', 'Teaching certificates for verification', 'application/pdf,' + IMG, 'Upload certificate', true, 'PDF or image, up to 5 MB. Reviewed by our team. Institutions can only see them if you consent.'],
  ['resume', 'Resume upload', 'application/pdf', 'Upload resume (PDF)', false, 'PDF, up to 5 MB. Shared only with institutions you apply to.'],
  ['lesson', 'Sample teaching videos & demos', MEDIA, 'Upload teaching demo', false, 'MP4/WebM video, PDF, or image, up to 25 MB. Visible to logged-in students on your profile.'],
]

export default function EducatorFiles({ onChanged }) {
  const { user, refreshUser } = useAuth()
  const [files, setFiles] = useState(null)
  const [introUrl, setIntroUrl] = useState('')
  const [err, setErr] = useState('')

  const load = () => {
    api('/files/mine').then(setFiles).catch(e => setErr(e.message))
    api('/educator/profile').then(p => setIntroUrl(p?.intro_video_url || '')).catch(() => {})
  }

  useEffect(() => { load() }, [])

  const run = async (fn, refresh = false) => {
    setErr('')
    try {
      await fn()
      await load()
      if (refresh) await refreshUser()
      onChanged?.()
    } catch (e) {
      setErr(e.message)
    }
  }

  if (!files) return <p>{err || 'Loading…'}</p>
  return (
    <div className="grid gap-5 md:grid-cols-2">
      {err && <p role="alert" className="text-red-700 md:col-span-2">{err}</p>}
      {SECTIONS.map(([kind, title, accept, label, consent, hint]) => (
        <div key={kind} className="card">
          <h3 className="font-bold text-lg">{title}</h3>
          <p className="text-sm text-navy/60 mb-3">{hint}</p>
          {kind === 'avatar' && user.avatar_url && (
            <img src={user.avatar_url} alt="Your profile" className="h-20 w-20 rounded-full object-cover mb-3 border border-navy/10" />
          )}
          {kind === 'intro_video' && introUrl && (
            <video src={introUrl} controls className="w-full max-h-48 rounded-xl mb-3 bg-black border border-navy/10" />
          )}
          <ul className="space-y-2 mb-3">
            {files.filter(f => f.kind === kind).map(f => (
              <li key={f.id} className="rounded-xl bg-mist p-2.5 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium break-all">
                    {f.filename}
                    {f.review_status && <em className="ml-2 capitalize text-teal-600">{f.review_status}</em>}
                  </span>
                  <span className="flex gap-3">
                    {kind !== 'avatar' && kind !== 'intro_video' && (
                      <button type="button" className="underline" onClick={() => run(() => openFile(f.id))}>Open</button>
                    )}
                    <button
                      type="button"
                      className="underline text-red-700"
                      onClick={() => run(() => api(`/files/${f.id}`, { method: 'DELETE' }), kind === 'avatar')}
                    >
                      Delete
                    </button>
                  </span>
                </div>
                {kind === 'certificate' && (
                  <label className="mt-1.5 flex gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      className="h-4 w-4 mt-0.5 accent-teal"
                      checked={f.consent_share}
                      onChange={e => run(() => api(`/files/${f.id}/consent`, { method: 'PATCH', body: { consent_share: e.target.checked } }))}
                    />
                    Share with institutions I apply to
                  </label>
                )}
              </li>
            ))}
          </ul>
          <FileField
            kind={kind}
            accept={accept}
            label={label}
            consent={consent}
            onDone={() => { load(); if (kind === 'avatar') refreshUser(); onChanged?.() }}
          />
        </div>
      ))}
    </div>
  )
}
