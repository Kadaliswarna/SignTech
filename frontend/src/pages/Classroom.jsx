import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import {
  Camera,
  Captions,
  CheckCircle2,
  ChevronDown,
  CircleDot,
  Eraser,
  FileText,
  Hand,
  MessageSquare,
  Mic,
  MicOff,
  MonitorUp,
  MousePointer2,
  Paperclip,
  PenTool,
  Redo2,
  Square,
  Trash2,
  Type,
  Undo2,
  Users,
  VideoOff,
} from 'lucide-react'
import { api, getToken, openFile, uploadFile, wsUrl } from '../api.js'
import { useAuth } from '../auth.jsx'

const ICE = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] }

export default function Classroom() {
  const { id } = useParams()
  const nav = useNavigate()
  const { user } = useAuth()

  const localVideoRef = useRef(null)
  const canvasRef = useRef(null)
  const wsRef = useRef(null)
  const pcsRef = useRef({})
  const streamRef = useRef(null)
  const screenTrackRef = useRef(null)
  const recRef = useRef(null)
  const recChunksRef = useRef([])
  const recRefState = useRef(false)
  const drawState = useRef({ down: false, x: 0, y: 0, startX: 0, startY: 0, snapshot: null })
  const historyRef = useRef([])
  const redoRef = useRef([])

  const [status, setStatus] = useState('Connecting to Live ISL Classroom…')
  const [visualAlert, setVisualAlert] = useState('')
  const [participants, setParticipants] = useState([])
  const [remoteStreams, setRemoteStreams] = useState([]) // [{ id, name, stream }]
  const [handRaised, setHandRaised] = useState(false)
  const [cam, setCam] = useState(true)
  const [mic, setMic] = useState(false)
  const [sharingScreen, setSharingScreen] = useState(false)
  const [showBoard, setShowBoard] = useState(true)
  const [wbTool, setWbTool] = useState('pen') // pen | eraser | text | shape | select
  const [wbShape, setWbShape] = useState('rect') // rect | circle | line
  const [shapeMenuOpen, setShapeMenuOpen] = useState(false)
  const [strokeSize, setStrokeSize] = useState(4)
  const [penColor, setPenColor] = useState('#EF1D1D')
  const [textInput, setTextInput] = useState(null) // { nx, ny, value }
  const [captionsOn, setCaptionsOn] = useState(false)
  const [captionLine, setCaptionLine] = useState('')
  const [chat, setChat] = useState([])
  const [materials, setMaterials] = useState([])
  const [sideTab, setSideTab] = useState('chat')
  const [recordConsent, setRecordConsent] = useState(false)
  const [recording, setRecording] = useState(false)
  const [courseStudents, setCourseStudents] = useState([])
  const [courseInfo, setCourseInfo] = useState(null)

  const courseId = id?.startsWith('course-') ? id.slice(7) : null

  const flashAlert = (text) => {
    setVisualAlert(text)
    setTimeout(() => setVisualAlert(prev => (prev === text ? '' : prev)), 6000)
  }

  // Load course details & attendance roster if educator
  useEffect(() => {
    if (!courseId) return
    api(`/school/courses/${courseId}`).then(setCourseInfo).catch(() => {})
    if (user?.role === 'educator') {
      api('/teacher/portal-full')
        .then(d => {
          const course = (d.courses || []).find(c => c.id === courseId)
          if (course) {
            setCourseStudents((d.students || []).filter(s => s.grade === course.grade))
          } else {
            setCourseStudents(d.students || [])
          }
        })
        .catch(() => {})
    }
  }, [courseId, user])

  const drawSegment = ({ mode = 'pen', shape = 'rect', x0, y0, x1, y1, color, size = 4, text = '' }) => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    const w = canvas.width
    const h = canvas.height
    ctx.save()
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    if (mode === 'erase') {
      ctx.strokeStyle = '#FFFFFF'
      ctx.lineWidth = (size || 4) * 3.5
      ctx.beginPath()
      ctx.moveTo(x0 * w, y0 * h)
      ctx.lineTo(x1 * w, y1 * h)
      ctx.stroke()
    } else if (mode === 'text' && text) {
      ctx.fillStyle = color || '#EF1D1D'
      ctx.font = `bold ${Math.max(16, (size || 4) * 4 + 8)}px sans-serif`
      ctx.fillText(text, x0 * w, y0 * h)
    } else if (mode === 'shape') {
      ctx.strokeStyle = color || '#EF1D1D'
      ctx.lineWidth = size || 4
      ctx.beginPath()
      if (shape === 'rect') {
        ctx.strokeRect(x0 * w, y0 * h, (x1 - x0) * w, (y1 - y0) * h)
      } else if (shape === 'circle') {
        const rx = Math.abs(x1 - x0) * w / 2
        const ry = Math.abs(y1 - y0) * h / 2
        const cx = ((x0 + x1) / 2) * w
        const cy = ((y0 + y1) / 2) * h
        ctx.ellipse(cx, cy, Math.max(1, rx), Math.max(1, ry), 0, 0, Math.PI * 2)
        ctx.stroke()
      } else {
        ctx.moveTo(x0 * w, y0 * h)
        ctx.lineTo(x1 * w, y1 * h)
        ctx.stroke()
      }
    } else {
      ctx.strokeStyle = color || '#EF1D1D'
      ctx.lineWidth = size || 4
      ctx.beginPath()
      ctx.moveTo(x0 * w, y0 * h)
      ctx.lineTo(x1 * w, y1 * h)
      ctx.stroke()
    }
    ctx.restore()
  }

  const pushBoardHistory = () => {
    const canvas = canvasRef.current
    if (!canvas) return
    historyRef.current = [...historyRef.current.slice(-24), canvas.toDataURL()]
    redoRef.current = []
  }

  const applyBoardSnapshot = (dataUrl) => {
    const canvas = canvasRef.current
    if (!canvas || !dataUrl) return
    const ctx = canvas.getContext('2d')
    const img = new Image()
    img.onload = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
    }
    img.src = dataUrl
  }

  const clearBoardLocal = () => {
    const canvas = canvasRef.current
    if (!canvas) return
    canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height)
  }

  useEffect(() => {
    let dead = false
    const send = (m) => wsRef.current?.readyState === 1 && wsRef.current.send(JSON.stringify(m))

    const getOrCreatePC = (peerId, peerName) => {
      if (pcsRef.current[peerId]) return pcsRef.current[peerId]
      const pc = new RTCPeerConnection(ICE)
      streamRef.current?.getTracks().forEach(t => pc.addTrack(t, streamRef.current))
      if (screenTrackRef.current) {
        const sender = pc.getSenders().find(s => s.track?.kind === 'video')
        if (sender) sender.replaceTrack(screenTrackRef.current)
      }
      pc.onicecandidate = e => e.candidate && send({ type: 'ice', target: peerId, data: e.candidate })
      pc.ontrack = e => {
        const remoteStream = e.streams[0]
        if (!remoteStream) return
        setRemoteStreams(prev => {
          const exists = prev.some(x => x.id === peerId)
          return exists
            ? prev.map(x => (x.id === peerId ? { ...x, stream: remoteStream } : x))
            : [...prev, { id: peerId, name: peerName || 'Participant', stream: remoteStream }]
        })
      }
      pcsRef.current[peerId] = pc
      return pc
    }

    ;(async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } },
          audio: true,
        })
        if (dead) {
          stream.getTracks().forEach(t => t.stop())
          return
        }
        stream.getAudioTracks().forEach(t => { t.enabled = false }) // silent-first default for Deaf classroom
        streamRef.current = stream
        if (localVideoRef.current) localVideoRef.current.srcObject = stream
      } catch {
        setStatus('Camera unavailable — continuing with visual whiteboard, chat & material sharing.')
      }

      const ws = new WebSocket(wsUrl(`/ws/classroom/${id}`))
      wsRef.current = ws
      ws.onopen = () => ws.send(JSON.stringify({ type: 'auth', token: getToken() }))
      ws.onclose = e => setStatus(
        e.code === 4403
          ? 'Access denied — you are not enrolled or assigned to this class.'
          : 'Classroom connection closed.',
      )
      ws.onmessage = async ({ data }) => {
        const m = JSON.parse(data)
        if (m.type === 'joined') {
          setParticipants(m.participants || [])
          setStatus(m.peers ? `Live in classroom (${m.participants?.length || 1} online)` : 'Live classroom ready — waiting for class participants')
        } else if (m.type === 'participants') {
          setParticipants(m.list || [])
        } else if (m.type === 'peer-joined') {
          flashAlert(`${m.name} (${m.role}) joined the ISL classroom`)
          setStatus('Participant connected — establishing WebRTC video…')
          const pc = getOrCreatePC(m.id, m.name)
          const offer = await pc.createOffer()
          await pc.setLocalDescription(offer)
          send({ type: 'offer', target: m.id, data: offer })
        } else if (m.type === 'peer-left') {
          flashAlert(`${m.name || 'Participant'} left the classroom`)
          if (pcsRef.current[m.id]) {
            pcsRef.current[m.id].close()
            delete pcsRef.current[m.id]
          }
          setRemoteStreams(prev => prev.filter(x => x.id !== m.id))
        } else if (m.type === 'offer') {
          const pc = getOrCreatePC(m.from_id, m.from)
          await pc.setRemoteDescription(m.data)
          const ans = await pc.createAnswer()
          await pc.setLocalDescription(ans)
          send({ type: 'answer', target: m.from_id, data: ans })
          setStatus(`Connected with ${m.from}`)
        } else if (m.type === 'answer') {
          const pc = pcsRef.current[m.from_id]
          if (pc) {
            await pc.setRemoteDescription(m.data)
            setStatus(`Connected with ${m.from}`)
          }
        } else if (m.type === 'ice') {
          const pc = pcsRef.current[m.from_id]
          if (pc) await pc.addIceCandidate(m.data).catch(() => {})
        } else if (m.type === 'chat') {
          setChat(c => [...c, { from: m.from, role: m.role, text: m.text, ts: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) }])
          flashAlert(`New chat message from ${m.from}`)
        } else if (m.type === 'caption') {
          setCaptionLine(`${m.from}: ${m.text}`)
        } else if (m.type === 'material') {
          setMaterials(xs => [...xs, m])
          flashAlert(`${m.from} shared class material: ${m.title}`)
        } else if (m.type === 'whiteboard') {
          if (m.action === 'clear') clearBoardLocal()
          else if (m.action === 'sync' && m.stroke?.snapshot) applyBoardSnapshot(m.stroke.snapshot)
          else if (m.action === 'draw' && m.stroke) drawSegment(m.stroke)
        } else if (m.type === 'hand') {
          flashAlert(m.raised ? `✋ ${m.from} raised their hand!` : `${m.from} lowered hand`)
        } else if (m.type === 'screen') {
          flashAlert(m.sharing ? `🖥️ ${m.from} started sharing their screen` : `${m.from} stopped screen sharing`)
        }
      }
    })()

    return () => {
      dead = true
      if (recRefState.current && recRef.current?.state === 'recording') recRef.current.stop()
      wsRef.current?.close()
      Object.values(pcsRef.current).forEach(pc => pc.close())
      streamRef.current?.getTracks().forEach(t => t.stop())
      screenTrackRef.current?.stop()
    }
  }, [id])

  // Optional speech captions when mic is active
  useEffect(() => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!captionsOn || !SR) return
    const rec = new SR()
    rec.continuous = true
    rec.interimResults = true
    rec.onresult = (e) => {
      const r = e.results[e.results.length - 1]
      const text = r[0].transcript
      setCaptionLine(`You: ${text}`)
      if (wsRef.current?.readyState === 1) {
        wsRef.current.send(JSON.stringify({ type: 'caption', text, final: r.isFinal }))
      }
    }
    try { rec.start() } catch {}
    return () => { try { rec.stop() } catch {} }
  }, [captionsOn])

  const sendWs = (obj) => {
    if (wsRef.current?.readyState === 1) wsRef.current.send(JSON.stringify(obj))
  }

  const toggleCam = () => {
    const t = streamRef.current?.getVideoTracks()[0]
    if (!t) return
    t.enabled = !t.enabled
    setCam(t.enabled)
  }

  const toggleMic = () => {
    const t = streamRef.current?.getAudioTracks()[0]
    if (!t) return
    t.enabled = !t.enabled
    setMic(t.enabled)
  }

  const toggleScreenShare = async () => {
    if (sharingScreen) {
      screenTrackRef.current?.stop()
      screenTrackRef.current = null
      const camTrack = streamRef.current?.getVideoTracks()[0]
      if (camTrack) {
        Object.values(pcsRef.current).forEach(pc => {
          const sender = pc.getSenders().find(s => s.track?.kind === 'video')
          if (sender) sender.replaceTrack(camTrack)
        })
        if (localVideoRef.current) localVideoRef.current.srcObject = streamRef.current
      }
      setSharingScreen(false)
      sendWs({ type: 'screen', sharing: false })
      return
    }
    try {
      const ds = await navigator.mediaDevices.getDisplayMedia({ video: true })
      const track = ds.getVideoTracks()[0]
      screenTrackRef.current = track
      Object.values(pcsRef.current).forEach(pc => {
        const sender = pc.getSenders().find(s => s.track?.kind === 'video')
        if (sender) sender.replaceTrack(track)
      })
      if (localVideoRef.current) localVideoRef.current.srcObject = ds
      setSharingScreen(true)
      sendWs({ type: 'screen', sharing: true })
      track.onended = () => {
        setSharingScreen(false)
        const camTrack = streamRef.current?.getVideoTracks()[0]
        if (camTrack) {
          Object.values(pcsRef.current).forEach(pc => {
            const sender = pc.getSenders().find(s => s.track?.kind === 'video')
            if (sender) sender.replaceTrack(camTrack)
          })
          if (localVideoRef.current) localVideoRef.current.srcObject = streamRef.current
        }
        sendWs({ type: 'screen', sharing: false })
      }
    } catch {
      flashAlert('Screen sharing cancelled or not permitted.')
    }
  }

  const toggleHand = () => {
    const next = !handRaised
    setHandRaised(next)
    sendWs({ type: 'hand', raised: next })
  }

  const toggleRecord = () => {
    if (recording) {
      recRef.current?.stop()
      setRecording(false)
      recRefState.current = false
      return
    }
    if (!recordConsent || !streamRef.current) {
      flashAlert('Confirm participant consent and ensure camera stream is active before recording.')
      return
    }
    recChunksRef.current = []
    const mr = new MediaRecorder(streamRef.current, { mimeType: 'video/webm' })
    mr.ondataavailable = e => { if (e.data.size > 0) recChunksRef.current.push(e.data) }
    mr.onstop = () => {
      const blob = new Blob(recChunksRef.current, { type: 'video/webm' })
      const a = document.createElement('a')
      a.href = URL.createObjectURL(blob)
      a.download = `SignTeach-ISL-Class-${new Date().toISOString().slice(0, 16)}.webm`
      a.click()
    }
    mr.start(1000)
    recRef.current = mr
    setRecording(true)
    recRefState.current = true
  }

  // Whiteboard pointer handlers
  const normPoint = (e) => {
    const rect = canvasRef.current.getBoundingClientRect()
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
    }
  }

  const onBoardDown = (e) => {
    if (wbTool === 'select') return
    const p = normPoint(e)
    if (wbTool === 'text') {
      setTextInput({ nx: p.x, ny: p.y, value: '' })
      return
    }
    pushBoardHistory()
    const ctx = canvasRef.current?.getContext('2d')
    const snap = wbTool === 'shape' && ctx ? ctx.getImageData(0, 0, canvasRef.current.width, canvasRef.current.height) : null
    drawState.current = { down: true, x: p.x, y: p.y, startX: p.x, startY: p.y, snapshot: snap }
  }

  const onBoardMove = (e) => {
    if (!drawState.current.down) return
    const p = normPoint(e)
    if (wbTool === 'shape') {
      const canvas = canvasRef.current
      if (canvas && drawState.current.snapshot) {
        canvas.getContext('2d').putImageData(drawState.current.snapshot, 0, 0)
      }
      drawSegment({ mode: 'shape', shape: wbShape, x0: drawState.current.startX, y0: drawState.current.startY, x1: p.x, y1: p.y, color: penColor, size: strokeSize })
      drawState.current.x = p.x
      drawState.current.y = p.y
      return
    }
    const mode = wbTool === 'eraser' ? 'erase' : 'pen'
    const stroke = { mode, x0: drawState.current.x, y0: drawState.current.y, x1: p.x, y1: p.y, color: penColor, size: strokeSize }
    drawSegment(stroke)
    sendWs({ type: 'whiteboard', action: 'draw', stroke })
    drawState.current.x = p.x
    drawState.current.y = p.y
  }

  const onBoardUp = () => {
    if (drawState.current.down && wbTool === 'shape') {
      const stroke = { mode: 'shape', shape: wbShape, x0: drawState.current.startX, y0: drawState.current.startY, x1: drawState.current.x, y1: drawState.current.y, color: penColor, size: strokeSize }
      sendWs({ type: 'whiteboard', action: 'draw', stroke })
    }
    drawState.current.down = false
    drawState.current.snapshot = null
  }

  const commitTextToBoard = (e) => {
    e.preventDefault()
    if (!textInput || !textInput.value.trim()) {
      setTextInput(null)
      return
    }
    pushBoardHistory()
    const stroke = { mode: 'text', x0: textInput.nx, y0: textInput.ny, color: penColor, size: strokeSize, text: textInput.value.trim() }
    drawSegment(stroke)
    sendWs({ type: 'whiteboard', action: 'draw', stroke })
    setTextInput(null)
  }

  const handleUndo = () => {
    if (historyRef.current.length === 0) return
    const canvas = canvasRef.current
    if (!canvas) return
    const current = canvas.toDataURL()
    const prev = historyRef.current[historyRef.current.length - 1]
    historyRef.current = historyRef.current.slice(0, -1)
    redoRef.current = [...redoRef.current.slice(-24), current]
    applyBoardSnapshot(prev)
    sendWs({ type: 'whiteboard', action: 'sync', stroke: { snapshot: prev } })
  }

  const handleRedo = () => {
    if (redoRef.current.length === 0) return
    const canvas = canvasRef.current
    if (!canvas) return
    const current = canvas.toDataURL()
    const next = redoRef.current[redoRef.current.length - 1]
    redoRef.current = redoRef.current.slice(0, -1)
    historyRef.current = [...historyRef.current.slice(-24), current]
    applyBoardSnapshot(next)
    sendWs({ type: 'whiteboard', action: 'sync', stroke: { snapshot: next } })
  }

  const sendChat = (e) => {
    e.preventDefault()
    const text = e.target.msg.value.trim()
    if (!text) return
    sendWs({ type: 'chat', text })
    setChat(c => [...c, { from: 'You', role: user?.role || 'member', text, ts: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) }])
    e.target.reset()
  }

  const shareLink = (e) => {
    e.preventDefault()
    const title = e.target.title.value.trim()
    const url = e.target.url.value.trim()
    if (!title || !url) return
    sendWs({ type: 'material', title, url })
    setMaterials(xs => [...xs, { from: 'You', title, url }])
    e.target.reset()
  }

  const shareFile = async (e) => {
    const file = e.target.files[0]
    e.target.value = ''
    if (!file) return
    try {
      const f = await uploadFile(file, { kind: 'material' })
      sendWs({ type: 'material', title: f.filename, file_id: f.id })
      setMaterials(xs => [...xs, { from: 'You', title: f.filename, file_id: f.id }])
    } catch (x) {
      flashAlert(x.message)
    }
  }

  const markStudentAttendance = async (studentId, st) => {
    if (!courseId) return
    try {
      await api('/school/attendance', {
        method: 'POST',
        body: {
          course_id: courseId,
          student_id: studentId,
          session_date: new Date().toISOString().slice(0, 10),
          status: st,
          notes: 'Live ISL Classroom check-in',
        },
      })
      flashAlert(`Marked student attendance: ${st}`)
    } catch (e) {
      flashAlert(e.message)
    }
  }

  return (
    <section className="mx-auto max-w-7xl px-4 py-6 space-y-4">
      {/* Header & Visual Notification Banner */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white rounded-2xl border border-navy/10 px-5 py-3.5 shadow-sm">
        <div>
          <p className="text-xs font-bold uppercase tracking-wide text-teal-600">SignTeach Live ISL Classroom</p>
          <h1 className="text-2xl font-extrabold text-navy">
            {courseInfo ? `Class ${courseInfo.grade} · ${courseInfo.subject} — ${courseInfo.title}` : 'Live Sign Language Session'}
          </h1>
          <p className="text-xs text-navy/70" role="status">{status}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-lavender px-3 py-1 text-xs font-bold text-lavender-600 flex items-center gap-1.5">
            <Users size={14} /> {participants.length || 1} Online
          </span>
          <button type="button" onClick={() => nav(-1)} className="btn-outline !py-2 !px-4 text-sm text-red-700">Leave Class</button>
        </div>
      </div>

      {visualAlert && (
        <div role="status" className="rounded-2xl border-2 border-teal bg-teal-50 px-4 py-2.5 text-sm font-bold text-navy flex items-center gap-2 animate-pulse">
          <CheckCircle2 className="text-teal shrink-0" size={18} />
          <span>{visualAlert}</span>
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-12 items-start">
        {/* Main Visual Stage: HD Signing Video + Interactive Whiteboard */}
        <div className="lg:col-span-8 space-y-4">
          <div className="grid gap-3 md:grid-cols-2">
            {/* Primary Remote Stream (or Placeholder encouraging crisp signing visibility) */}
            <div className="relative rounded-2xl overflow-hidden bg-navy aspect-video border-2 border-navy/15 flex items-center justify-center">
              {remoteStreams.length > 0 ? (
                <video
                  autoPlay
                  playsInline
                  ref={el => { if (el && el.srcObject !== remoteStreams[0].stream) el.srcObject = remoteStreams[0].stream }}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="text-center text-white/80 p-6">
                  <Camera className="mx-auto mb-2 text-teal" size={34} />
                  <p className="font-bold">Waiting for Remote Signing Video</p>
                  <p className="text-xs text-white/60 mt-1">Ensure good lighting so hands and facial expressions stay clear.</p>
                </div>
              )}
              {remoteStreams.length > 0 && (
                <span className="absolute bottom-2 left-2 rounded-lg bg-navy/80 text-white px-2.5 py-1 text-xs font-bold">
                  {remoteStreams[0].name}
                </span>
              )}
            </div>

            {/* Self Camera View (unflipped or crisp preview so signer checks hand framing) */}
            <div className="relative rounded-2xl overflow-hidden bg-navy aspect-video border-2 border-teal/40">
              <video ref={localVideoRef} autoPlay playsInline muted className="w-full h-full object-cover" />
              <span className="absolute bottom-2 left-2 rounded-lg bg-teal text-white px-2.5 py-1 text-xs font-bold">
                You ({user?.full_name}) {sharingScreen ? '· Screen Sharing' : ''}
              </span>
              {handRaised && (
                <span className="absolute top-2 right-2 rounded-full bg-lavender text-navy px-3 py-1 text-xs font-extrabold shadow">
                  ✋ Hand Raised
                </span>
              )}
            </div>
          </div>

          {remoteStreams.length > 1 && (
            <div className="grid grid-cols-3 gap-2">
              {remoteStreams.slice(1).map(rs => (
                <div key={rs.id} className="relative rounded-xl overflow-hidden bg-navy aspect-video">
                  <video autoPlay playsInline ref={el => { if (el && el.srcObject !== rs.stream) el.srcObject = rs.stream }} className="w-full h-full object-cover" />
                  <span className="absolute bottom-1 left-1 rounded bg-navy/80 text-white px-2 py-0.5 text-[11px]">{rs.name}</span>
                </div>
              ))}
            </div>
          )}

          {/* Live Caption Bar */}
          {captionLine && (
            <div className="rounded-xl bg-navy text-white px-4 py-2.5 text-sm font-semibold border border-teal/40">
              <span className="text-teal mr-2">[LIVE CAPTIONS]</span>{captionLine}
            </div>
          )}

          {/* Control Bar */}
          <div className="card !p-3 flex flex-wrap items-center gap-2">
            <button type="button" onClick={toggleCam} className={cam ? 'btn-primary !py-2 !px-3.5 text-xs' : 'btn-outline !py-2 !px-3.5 text-xs'}>
              {cam ? <Camera size={15} /> : <VideoOff size={15} />} {cam ? 'Camera On (HD)' : 'Camera Off'}
            </button>
            <button type="button" onClick={toggleMic} className={mic ? 'btn-primary !py-2 !px-3.5 text-xs' : 'btn-outline !py-2 !px-3.5 text-xs'}>
              {mic ? <Mic size={15} /> : <MicOff size={15} />} {mic ? 'Mic On' : 'Mic Muted'}
            </button>
            <button type="button" onClick={toggleScreenShare} className={sharingScreen ? 'btn-primary !py-2 !px-3.5 text-xs' : 'btn-outline !py-2 !px-3.5 text-xs'}>
              <MonitorUp size={15} /> {sharingScreen ? 'Stop Screen Share' : 'Share Screen'}
            </button>
            <button type="button" onClick={() => setShowBoard(b => !b)} className={showBoard ? 'btn-primary !py-2 !px-3.5 text-xs' : 'btn-outline !py-2 !px-3.5 text-xs'}>
              <PenTool size={15} /> {showBoard ? 'Hide Whiteboard' : 'Show Whiteboard'}
            </button>
            <button type="button" onClick={toggleHand} className={handRaised ? 'btn-primary !py-2 !px-3.5 text-xs' : 'btn-outline !py-2 !px-3.5 text-xs'}>
              <Hand size={15} /> {handRaised ? 'Lower Hand' : 'Raise Hand'}
            </button>
            <button type="button" onClick={() => setCaptionsOn(c => !c)} className={captionsOn ? 'btn-primary !py-2 !px-3.5 text-xs' : 'btn-outline !py-2 !px-3.5 text-xs'}>
              <Captions size={15} /> {captionsOn ? 'Captions Active' : 'Speech Captions'}
            </button>
            <button type="button" onClick={toggleRecord} className={recording ? 'btn-outline !py-2 !px-3.5 text-xs text-red-700 border-red-400' : 'btn-outline !py-2 !px-3.5 text-xs'}>
              <CircleDot size={15} /> {recording ? 'Stop & Save WebM' : 'Record (Consented)'}
            </button>
            <label className="inline-flex items-center gap-1.5 text-xs text-navy/80 ml-auto cursor-pointer">
              <input type="checkbox" checked={recordConsent} onChange={e => setRecordConsent(e.target.checked)} className="accent-teal" />
              Recording consent
            </label>
          </div>

          {/* Interactive Synced Digital Whiteboard */}
          {showBoard && (
            <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
              {/* Top Header */}
              <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 bg-white">
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-xl bg-[#EDE9FE] text-[#6544E2] grid place-items-center shrink-0">
                    <PenTool size={20} />
                  </div>
                  <div>
                    <h2 className="text-base sm:text-lg font-extrabold text-navy leading-tight">
                      Interactive Synced Digital Whiteboard
                    </h2>
                    <p className="text-xs text-slate-500">Real-time • Collaborative • Accessible</p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-xs font-semibold text-emerald-700">
                    <span className="h-2 w-2 rounded-full bg-emerald-500" />
                    Synced (Live)
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-50 border border-slate-200 px-3 py-1 text-xs font-semibold text-slate-700">
                    <Users size={13} className="text-slate-500" />
                    {participants.length || 1} Online
                  </span>
                </div>
              </div>

              {/* Toolbar */}
              <div className="flex flex-wrap items-center gap-2 px-3.5 py-2.5 bg-[#F8FAFC] border-y border-slate-200">
                {/* Tool Buttons */}
                <button
                  type="button"
                  onClick={() => { setWbTool('pen'); setShapeMenuOpen(false) }}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold border transition ${wbTool === 'pen' ? 'bg-[#6544E2] text-white border-[#6544E2] shadow-sm' : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'}`}
                >
                  <PenTool size={14} /> Pen
                </button>
                <button
                  type="button"
                  onClick={() => { setWbTool('eraser'); setShapeMenuOpen(false) }}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold border transition ${wbTool === 'eraser' ? 'bg-[#6544E2] text-white border-[#6544E2] shadow-sm' : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'}`}
                >
                  <Eraser size={14} /> Eraser
                </button>
                <button
                  type="button"
                  onClick={() => { setWbTool('text'); setShapeMenuOpen(false) }}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold border transition ${wbTool === 'text' ? 'bg-[#6544E2] text-white border-[#6544E2] shadow-sm' : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'}`}
                >
                  <Type size={14} /> Text
                </button>
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => { setWbTool('shape'); setShapeMenuOpen(o => !o) }}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold border transition ${wbTool === 'shape' ? 'bg-[#6544E2] text-white border-[#6544E2] shadow-sm' : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'}`}
                  >
                    <Square size={14} /> Shape <ChevronDown size={13} />
                  </button>
                  {shapeMenuOpen && (
                    <div className="absolute left-0 top-10 z-20 w-32 rounded-xl border border-slate-200 bg-white p-1 shadow-lg text-xs">
                      {[['rect', 'Rectangle'], ['circle', 'Circle'], ['line', 'Line']].map(([sh, lbl]) => (
                        <button
                          key={sh}
                          type="button"
                          onClick={() => { setWbShape(sh); setWbTool('shape'); setShapeMenuOpen(false) }}
                          className={`w-full text-left px-2.5 py-1.5 rounded-lg font-medium ${wbShape === sh ? 'bg-[#EDE9FE] text-[#6544E2]' : 'hover:bg-slate-50 text-slate-700'}`}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => { setWbTool('select'); setShapeMenuOpen(false) }}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold border transition ${wbTool === 'select' ? 'bg-[#6544E2] text-white border-[#6544E2] shadow-sm' : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'}`}
                >
                  <MousePointer2 size={14} /> Select
                </button>

                {/* Stroke Width Picker */}
                <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-1.5 py-1">
                  {[
                    [2, 'h-1.5 w-1.5'],
                    [4, 'h-2.5 w-2.5'],
                    [8, 'h-3.5 w-3.5'],
                  ].map(([sz, dotCls]) => (
                    <button
                      key={sz}
                      type="button"
                      aria-label={`Stroke size ${sz}`}
                      onClick={() => setStrokeSize(sz)}
                      className={`h-7 w-7 rounded-lg grid place-items-center transition ${strokeSize === sz ? 'bg-[#EDE9FE] border border-[#C4B5FD]' : 'hover:bg-slate-50'}`}
                    >
                      <span className={`rounded-full bg-[#0B1528] ${dotCls}`} />
                    </button>
                  ))}
                </div>

                {/* Color Palette */}
                <div className="flex items-center gap-2 px-1">
                  {['#0B1528', '#0052CC', '#EF1D1D', '#0E8F52', '#7C2AE8'].map(col => (
                    <button
                      key={col}
                      type="button"
                      aria-label={`Select color ${col}`}
                      onClick={() => setPenColor(col)}
                      className={`h-6 w-6 rounded-full transition ${penColor === col ? 'ring-2 ring-offset-2 scale-105' : 'hover:scale-105'}`}
                      style={{ backgroundColor: col, '--tw-ring-color': col }}
                    />
                  ))}
                </div>

                {/* Undo, Redo, Clear */}
                <div className="ml-auto flex items-center gap-2">
                  <div className="flex items-center rounded-xl border border-slate-200 bg-white overflow-hidden">
                    <button
                      type="button"
                      onClick={handleUndo}
                      aria-label="Undo"
                      className="px-2.5 py-1.5 text-slate-600 hover:bg-slate-50 border-r border-slate-200"
                    >
                      <Undo2 size={15} />
                    </button>
                    <button
                      type="button"
                      onClick={handleRedo}
                      aria-label="Redo"
                      className="px-2.5 py-1.5 text-slate-600 hover:bg-slate-50"
                    >
                      <Redo2 size={15} />
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => { pushBoardHistory(); clearBoardLocal(); sendWs({ type: 'whiteboard', action: 'clear' }) }}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <Trash2 size={14} className="text-slate-500" /> Clear
                  </button>
                </div>
              </div>

              {/* Drawing Canvas */}
              <div className="relative p-2.5 bg-white">
                <canvas
                  ref={canvasRef}
                  width={960}
                  height={420}
                  onMouseDown={onBoardDown}
                  onMouseMove={onBoardMove}
                  onMouseUp={onBoardUp}
                  onMouseLeave={onBoardUp}
                  className={`w-full h-80 rounded-xl bg-white border-2 border-[#C7BDF8] touch-none ${wbTool === 'select' ? 'cursor-default' : wbTool === 'text' ? 'cursor-text' : 'cursor-crosshair'}`}
                />
                {textInput && (
                  <form
                    onSubmit={commitTextToBoard}
                    className="absolute flex items-center gap-1 bg-white p-1.5 rounded-xl border-2 border-[#6544E2] shadow-lg"
                    style={{ left: `${Math.min(72, textInput.nx * 100)}%`, top: `${Math.min(78, textInput.ny * 100)}%` }}
                  >
                    <input
                      autoFocus
                      value={textInput.value}
                      onChange={e => setTextInput(t => ({ ...t, value: e.target.value }))}
                      placeholder="Type & press Enter…"
                      className="text-xs px-2 py-1 outline-none w-36 text-navy font-semibold"
                    />
                    <button className="rounded-lg bg-[#6544E2] text-white px-2 py-1 text-[11px] font-bold">Add</button>
                    <button type="button" onClick={() => setTextInput(null)} className="text-xs px-1.5 text-slate-500">×</button>
                  </form>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Right Sidebar: Chat, Participants, Materials, Attendance */}
        <aside className="lg:col-span-4 card space-y-4">
          <div className="flex flex-wrap gap-1.5 border-b border-navy/10 pb-2.5">
            {[
              ['chat', 'Chat', MessageSquare],
              ['people', `People (${participants.length || 1})`, Users],
              ['materials', 'Materials', FileText],
              ...(user?.role === 'educator' && courseId ? [['attendance', 'Attendance', CheckCircle2]] : []),
            ].map(([tid, label, Icon]) => (
              <button
                key={tid}
                type="button"
                onClick={() => setSideTab(tid)}
                className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-bold ${sideTab === tid ? 'bg-teal text-white' : 'bg-mist text-navy'}`}
              >
                <Icon size={13} /> {label}
              </button>
            ))}
          </div>

          {sideTab === 'chat' && (
            <div className="space-y-3">
              <div className="h-72 overflow-y-auto space-y-2 rounded-xl bg-mist p-3 border border-navy/10">
                {chat.length === 0 ? <p className="text-xs text-navy/60">No chat messages yet. Type below to communicate visibly.</p> : chat.map((c, i) => (
                  <div key={i} className="rounded-lg bg-white p-2 text-xs shadow-sm">
                    <div className="flex justify-between text-navy/60 mb-0.5">
                      <strong className="text-navy">{c.from}</strong>
                      <span>{c.ts}</span>
                    </div>
                    <p className="text-navy">{c.text}</p>
                  </div>
                ))}
              </div>
              <form onSubmit={sendChat} className="flex gap-2">
                <input name="msg" className="input text-sm" placeholder="Type message…" aria-label="Classroom message" />
                <button className="btn-primary !py-2 !px-4 text-sm">Send</button>
              </form>
            </div>
          )}

          {sideTab === 'people' && (
            <ul className="space-y-2">
              {participants.length === 0 ? (
                <li className="rounded-xl bg-mist p-3 text-sm">{user?.full_name} ({user?.role})</li>
              ) : participants.map(p => (
                <li key={p.id} className="rounded-xl bg-mist p-3 flex items-center justify-between text-sm">
                  <span className="font-bold text-navy">{p.name}</span>
                  <span className="rounded-full bg-teal-50 text-teal-600 px-2.5 py-0.5 text-xs font-bold capitalize">{p.role}</span>
                </li>
              ))}
            </ul>
          )}

          {sideTab === 'materials' && (
            <div className="space-y-3">
              <ul className="space-y-2 max-h-48 overflow-y-auto">
                {materials.length === 0 ? <li className="text-xs text-navy/60">No files or links shared in this live session yet.</li> : materials.map((m, i) => (
                  <li key={i} className="rounded-xl bg-mist p-2.5 flex items-center justify-between text-xs">
                    <span className="truncate font-semibold">{m.from}: {m.title}</span>
                    {m.file_id ? (
                      <button type="button" onClick={() => openFile(m.file_id)} className="text-teal-600 font-bold underline">Open</button>
                    ) : (
                      <a href={m.url} target="_blank" rel="noreferrer" className="text-teal-600 font-bold underline">Open</a>
                    )}
                  </li>
                ))}
              </ul>
              <label className="btn-outline w-full cursor-pointer text-xs !py-2">
                <Paperclip size={14} /> Upload &amp; Share PDF / Diagram
                <input type="file" accept=".pdf,image/*,video/mp4,video/webm" onChange={shareFile} className="sr-only" />
              </label>
              <form onSubmit={shareLink} className="space-y-2 pt-2 border-t border-navy/10">
                <input name="title" required className="input text-xs" placeholder="Resource title" />
                <input name="url" type="url" required className="input text-xs" placeholder="https://link-to-material" />
                <button className="btn-outline w-full !py-1.5 text-xs">Share Link</button>
              </form>
            </div>
          )}

          {sideTab === 'attendance' && (
            <div className="space-y-2">
              <p className="text-xs text-navy/70">Mark live attendance for today ({new Date().toISOString().slice(0, 10)}):</p>
              {courseStudents.length === 0 ? <p className="text-xs text-navy/60">No students listed for this grade.</p> : courseStudents.map(st => (
                <div key={st.id} className="rounded-xl bg-mist p-2.5 flex items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-navy">{st.full_name}</span>
                  <div className="flex gap-1">
                    <button type="button" onClick={() => markStudentAttendance(st.id, 'present')} className="rounded bg-teal text-white px-2 py-1 font-bold">Present</button>
                    <button type="button" onClick={() => markStudentAttendance(st.id, 'absent')} className="rounded bg-red-600 text-white px-2 py-1 font-bold">Absent</button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </aside>
      </div>
    </section>
  )
}
