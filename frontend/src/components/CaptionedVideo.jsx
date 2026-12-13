import { useEffect, useState } from 'react'
import { Captions, CheckCircle2, Play, RotateCcw } from 'lucide-react'

function parseVtt(text) {
  return text
    .split(/\r?\n\r?\n/)
    .map(b => b.trim())
    .filter(b => b && !b.startsWith('WEBVTT') && b.includes('-->'))
    .map(b => {
      const lines = b.split(/\r?\n/)
      return { time: lines[0], text: lines.slice(1).join(' ') }
    })
}

export default function CaptionedVideo({ videoUrl, captionsVtt, title, onCompleted }) {
  const isPlaceholder = !videoUrl || videoUrl.startsWith('/sample-videos/')
  const [cues, setCues] = useState([])
  const [playing, setPlaying] = useState(false)
  const [step, setStep] = useState(0)
  const [done, setDone] = useState(false)

  useEffect(() => {
    setPlaying(false)
    setStep(0)
    setDone(false)
    if (!captionsVtt) return
    fetch(captionsVtt)
      .then(r => (r.ok ? r.text() : ''))
      .then(t => setCues(t ? parseVtt(t) : []))
      .catch(() => setCues([]))
  }, [captionsVtt, videoUrl])

  useEffect(() => {
    if (!isPlaceholder || !playing || cues.length === 0) return
    const timer = setInterval(() => {
      setStep(prev => {
        if (prev + 1 >= cues.length) {
          setPlaying(false)
          setDone(true)
          onCompleted?.()
          return prev
        }
        return prev + 1
      })
    }, 3200)
    return () => clearInterval(timer)
  }, [isPlaceholder, playing, cues.length, onCompleted])

  return (
    <div className="space-y-3">
      {isPlaceholder ? (
        <div className="rounded-2xl bg-navy text-white overflow-hidden border border-navy/15">
          <div className="p-6 sm:p-8 flex flex-col items-center text-center min-h-[250px] justify-center bg-gradient-to-br from-navy via-[#14305A] to-[#0E8F83]/40">
            <span className="rounded-full bg-white/15 px-3 py-1 text-xs font-bold tracking-wide uppercase mb-3">
              ISL Placeholder Video Lesson · No Audio Required
            </span>
            <p className="text-4xl mb-2" aria-hidden="true">{playing ? '🤟' : '✋'}</p>
            <h3 className="text-xl font-extrabold">{title}</h3>
            <div className="mt-4 w-full max-w-xl rounded-xl bg-black/55 px-4 py-3 text-base sm:text-lg font-medium min-h-[3.5rem] flex items-center justify-center" aria-live="polite">
              {cues[step]?.text || 'Press Play Lesson to view the captioned ISL visual walkthrough.'}
            </div>
            <div className="mt-4 flex flex-wrap gap-3 justify-center">
              <button
                type="button"
                onClick={() => { if (done) setStep(0); setDone(false); setPlaying(p => !p) }}
                className="btn-primary !px-6 !py-3 text-base"
              >
                <Play size={18} /> {playing ? 'Pause' : done ? 'Replay Lesson' : 'Play Lesson'}
              </button>
              <button
                type="button"
                onClick={() => { setPlaying(false); setStep(Math.max(0, cues.length - 1)); setDone(true); onCompleted?.() }}
                className="btn-outline !bg-white/10 !text-white !border-white/30 !px-5 !py-3"
              >
                <CheckCircle2 size={18} /> Mark Video Watched
              </button>
              {step > 0 && (
                <button
                  type="button"
                  onClick={() => { setPlaying(false); setStep(0); setDone(false) }}
                  className="btn-outline !bg-white/10 !text-white !border-white/30 !px-4 !py-3"
                  aria-label="Restart lesson"
                >
                  <RotateCcw size={18} />
                </button>
              )}
            </div>
          </div>
          {cues.length > 0 && (
            <div className="bg-navy/95 px-4 py-2 flex items-center gap-2 text-xs text-white/75 border-t border-white/10">
              <Captions size={15} className="text-teal shrink-0" />
              <span>Caption {step + 1} of {cues.length}</span>
              <div className="flex-1 h-1.5 bg-white/15 rounded-full overflow-hidden ml-2">
                <div className="h-full bg-teal transition-all" style={{ width: `${((step + 1) / cues.length) * 100}%` }} />
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="rounded-2xl overflow-hidden bg-black border border-navy/15">
          <video
            src={videoUrl}
            controls
            onEnded={() => { setDone(true); onCompleted?.() }}
            className="w-full max-h-[420px]"
          >
            {captionsVtt && <track kind="captions" src={captionsVtt} srcLang="en" label="English Captions" default />}
          </video>
        </div>
      )}

      {cues.length > 0 && (
        <details className="rounded-xl bg-mist p-3 border border-navy/10">
          <summary className="cursor-pointer font-semibold text-sm flex items-center gap-2 text-navy">
            <Captions size={16} className="text-teal" /> Full Visual Captions &amp; Transcript
          </summary>
          <ul className="mt-2 space-y-1 text-sm text-navy/80">
            {cues.map((c, i) => (
              <li key={i} className={`rounded-lg px-2 py-1 ${i === step && isPlaceholder ? 'bg-lavender/60 font-semibold text-navy' : ''}`}>
                <span className="font-mono text-xs text-navy/50 mr-2">{c.time.split(' ')[0]}</span>{c.text}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  )
}
