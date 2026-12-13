import { useEffect, useState } from 'react'
import { ArrowRightLeft, BookOpen, CheckCircle2, Layers, Plus, Trash2, UserCheck, Users, XCircle } from 'lucide-react'
import { api } from '../api.js'
import { csv } from './statuses.js'

export default function AdminSectionsPanel({ onReloadParent }) {
  const [data, setData] = useState(null)
  const [gradeFilter, setGradeFilter] = useState('all')
  const [expanded, setExpanded] = useState({})
  const [allocDrafts, setAllocDrafts] = useState({})
  const [transferDrafts, setTransferDrafts] = useState({})
  const [showAddTeacher, setShowAddTeacher] = useState(false)
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')

  const load = () => {
    api('/admin/sections-overview').then(setData).catch(e => setErr(e.message))
  }

  useEffect(() => { load() }, [])

  const run = async (fn, note) => {
    setErr('')
    setMsg('')
    try {
      await fn()
      if (note) setMsg(note)
      load()
      onReloadParent?.()
    } catch (e) {
      setErr(e.message)
    }
  }

  const addTeacher = async (e) => {
    e.preventDefault()
    const f = Object.fromEntries(new FormData(e.target))
    await run(
      () => api('/admin/teachers', {
        method: 'POST',
        body: {
          full_name: f.full_name,
          email: f.email.trim(),
          password: f.password,
          location: f.location || null,
          phone: f.phone || null,
          qualifications: csv(f.qualifications),
          subjects: csv(f.subjects),
          experience_years: Number(f.experience_years) || 2,
          isl_level: f.isl_level || 'Native / Fluent',
          assign_grade: f.assign_grade ? Number(f.assign_grade) : null,
          assign_section: f.assign_section || null,
        },
      }),
      `Added approved educator ${f.full_name}.`,
    )
    setShowAddTeacher(false)
    e.target.reset()
  }

  if (!data) return <p className="py-6">{err || 'Loading Classes, Sections & Teachers…'}</p>

  const { summary, classes, pending_students, teachers } = data
  const approvedTeachers = teachers.filter(t => t.school_approved || ['appointed', 'active'].includes(t.recruitment_status))
  const allSectionOptions = classes.flatMap(c => c.sections.map(s => ({
    key: `${c.grade}-${s.section}`,
    grade: c.grade,
    section: s.section,
    label: `Class ${c.grade} – Sec ${s.section} (${s.available_seats} seats free)`,
    full: s.available_seats <= 0,
  })))

  const visibleClasses = gradeFilter === 'all' ? classes : classes.filter(c => String(c.grade) === gradeFilter)

  return (
    <div className="space-y-8">
      {/* 1. School Capacity & Allocation Summary */}
      <div className="grid gap-4 grid-cols-2 sm:grid-cols-3 lg:grid-cols-6">
        <div className="card !p-4"><p className="text-xs text-navy/70">Total Classes</p><p className="text-2xl font-extrabold text-navy">{summary.total_classes}</p></div>
        <div className="card !p-4"><p className="text-xs text-navy/70">Total Sections</p><p className="text-2xl font-extrabold text-navy">{summary.total_sections}</p></div>
        <div className="card !p-4"><p className="text-xs text-navy/70">School Capacity</p><p className="text-2xl font-extrabold text-teal-600">{summary.total_capacity}</p></div>
        <div className="card !p-4"><p className="text-xs text-navy/70">Enrolled Students</p><p className="text-2xl font-extrabold text-navy">{summary.total_enrolled}</p></div>
        <div className="card !p-4"><p className="text-xs text-navy/70">Available Seats</p><p className="text-2xl font-extrabold text-teal-600">{summary.available_seats}</p></div>
        <div className="card !p-4"><p className="text-xs text-navy/70">Pending Allocation</p><p className="text-2xl font-extrabold text-lavender-600">{summary.pending_students}</p></div>
      </div>

      {msg && <p role="status" className="rounded-xl bg-teal-50 border border-teal/20 text-teal-600 p-3 font-semibold text-sm">{msg}</p>}
      {err && <p role="alert" className="rounded-xl bg-red-50 border border-red-200 text-red-700 p-3 text-sm">{err}</p>}

      {/* 2. Pending Student Allocation Queue */}
      <div className="card space-y-4 border-l-4 border-l-lavender-600">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-xl font-extrabold text-navy flex items-center gap-2">
              <UserCheck className="text-teal" size={20} /> Pending Student Allocations ({pending_students.length})
            </h2>
            <p className="text-xs text-navy/70">Allocate registered students to Class 1–10 and Section A or B (max 15 students per section), or reject enrollment.</p>
          </div>
        </div>
        {pending_students.length === 0 ? (
          <p className="text-sm text-navy/65">All registered students have been processed.</p>
        ) : pending_students.map(st => {
          const d = allocDrafts[st.user_id] || {}
          const gr = d.grade ?? (st.applying_grade || 1)
          const sec = d.section ?? (st.section || 'A')
          const notes = d.notes ?? (st.admission_notes || '')
          const targetObj = allSectionOptions.find(o => o.grade === Number(gr) && o.section === sec)
          return (
            <div key={st.user_id} className="rounded-xl bg-mist p-4 border border-navy/10 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-navy">{st.full_name}</span>
                    <span className="rounded-full bg-lavender px-2.5 py-0.5 text-xs font-bold capitalize text-lavender-600">{st.admission_status.replace(/_/g, ' ')}</span>
                  </div>
                  <p className="text-xs text-navy/75 mt-0.5">
                    {st.email} · DOB: {st.dob || '—'} · Registered Class: {st.applying_grade || '—'} · Guardian: {st.parent_name || '—'} ({st.parent_contact || '—'}) {st.previous_school ? `· Prev: ${st.previous_school}` : ''}
                  </p>
                </div>
              </div>
              <div className="grid gap-2 sm:grid-cols-5 items-center text-xs">
                <select className="input bg-white text-xs" value={gr} onChange={e => setAllocDrafts(p => ({ ...p, [st.user_id]: { ...d, grade: Number(e.target.value) } }))}>
                  {[1,2,3,4,5,6,7,8,9,10].map(g => <option key={g} value={g}>Class {g}</option>)}
                </select>
                <select className="input bg-white text-xs" value={sec} onChange={e => setAllocDrafts(p => ({ ...p, [st.user_id]: { ...d, section: e.target.value } }))}>
                  {['A', 'B'].map(sOpt => {
                    const info = allSectionOptions.find(o => o.grade === Number(gr) && o.section === sOpt)
                    return <option key={sOpt} value={sOpt}>Section {sOpt} ({info ? `${info.label.split('(')[1]}` : '15 seats'})</option>
                  })}
                </select>
                <input className="input bg-white text-xs" placeholder="Allocation note…" value={notes} onChange={e => setAllocDrafts(p => ({ ...p, [st.user_id]: { ...d, notes: e.target.value } }))} />
                <button
                  type="button"
                  disabled={targetObj?.full}
                  onClick={() => run(() => api(`/admin/students/${st.user_id}/allocate`, {
                    method: 'POST',
                    body: { grade: Number(gr), section: sec, action: 'approve', admin_notes: notes || null },
                  }), `Allocated ${st.full_name} to Class ${gr} – Section ${sec}.`)}
                  className="btn-primary !py-2 text-xs"
                >
                  <CheckCircle2 size={14} /> {targetObj?.full ? 'Section Full (15/15)' : 'Approve & Allocate'}
                </button>
                <button
                  type="button"
                  onClick={() => run(() => api(`/admin/students/${st.user_id}/allocate`, {
                    method: 'POST',
                    body: { grade: Number(gr), section: sec, action: 'reject', admin_notes: notes || 'Rejected by Admin' },
                  }), `Rejected enrollment for ${st.full_name}.`)}
                  className="btn-outline !py-2 text-xs text-red-700"
                >
                  <XCircle size={14} /> Reject
                </button>
              </div>
            </div>
          )
        })}
      </div>

      {/* 3. All 10 Classes & 20 Sections Management Grid */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-2xl font-extrabold text-navy flex items-center gap-2"><Layers className="text-teal" /> School Classes 1–10 (Section A &amp; Section B)</h2>
          <select value={gradeFilter} onChange={e => setGradeFilter(e.target.value)} className="input !w-auto text-sm">
            <option value="all">All 10 Classes (20 Sections)</option>
            {[1,2,3,4,5,6,7,8,9,10].map(g => <option key={g} value={String(g)}>Class {g}</option>)}
          </select>
        </div>

        <div className="space-y-5">
          {visibleClasses.map(cls => (
            <div key={cls.grade} className="card space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-navy/10 pb-2.5">
                <h3 className="text-xl font-extrabold text-navy">Class {cls.grade}</h3>
                <span className="text-xs font-bold text-teal-600 bg-teal-50 px-3 py-1 rounded-full">
                  Enrolled: {cls.enrolled_count} / {cls.max_capacity} · Available Seats: {cls.max_capacity - cls.enrolled_count}
                </span>
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                {cls.sections.map(sec => {
                  const key = `${sec.grade}-${sec.section}`
                  const isOpen = Boolean(expanded[key])
                  const pct = Math.min(100, Math.round((sec.enrolled_count / sec.max_capacity) * 100))
                  return (
                    <div key={sec.id} className="rounded-2xl border border-navy/15 bg-mist/60 p-4 space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-extrabold text-navy text-base">Class {sec.grade} – Section {sec.section}</p>
                          <p className="text-xs text-navy/70">
                            Enrolled: <strong>{sec.enrolled_count} / {sec.max_capacity}</strong> · Available Seats: <strong className="text-teal-600">{sec.available_seats}</strong>
                          </p>
                        </div>
                        <button type="button" onClick={() => setExpanded(e => ({ ...e, [key]: !e[key] }))} className="btn-outline !py-1 !px-2.5 text-xs">
                          {isOpen ? 'Hide Students' : `Students (${sec.enrolled_count})`}
                        </button>
                      </div>

                      <div className="h-2 rounded-full bg-white border border-navy/10 overflow-hidden">
                        <div className="h-full bg-teal transition-all" style={{ width: `${pct}%` }} />
                      </div>

                      {/* Assign Section Teacher */}
                      <label className="block text-xs">
                        <span className="font-bold text-navy/80 block mb-1">Assigned Section Teacher</span>
                        <select
                          className="input bg-white text-xs"
                          value={sec.teacher_id || ''}
                          onChange={e => run(() => api(`/admin/sections/${sec.grade}/${sec.section}/teacher`, {
                            method: 'PATCH',
                            body: { teacher_id: e.target.value || null },
                          }), `Updated teacher for Class ${sec.grade} Section ${sec.section}.`)}
                        >
                          <option value="">— Unassigned (Select Approved Teacher) —</option>
                          {approvedTeachers.map(t => (
                            <option key={t.user_id} value={t.user_id}>{t.full_name} ({t.assigned_sections.length} sec)</option>
                          ))}
                        </select>
                      </label>

                      {/* Section Student Roster & Transfer */}
                      {isOpen && (
                        <div className="pt-2 border-t border-navy/10 space-y-2">
                          {sec.students.length === 0 ? (
                            <p className="text-xs text-navy/60">No students enrolled in Section {sec.section} yet.</p>
                          ) : sec.students.map(st => {
                            const td = transferDrafts[st.user_id] || `${sec.grade}-${sec.section === 'A' ? 'B' : 'A'}`
                            const [tG, tS] = td.split('-')
                            return (
                              <div key={st.user_id} className="rounded-xl bg-white p-2.5 border border-navy/10 text-xs space-y-2">
                                <div className="flex items-center justify-between gap-2">
                                  <div>
                                    <p className="font-bold text-navy">{st.full_name}</p>
                                    <p className="text-[11px] text-navy/65">Att: {st.attendance_pct}% · Lessons: {st.lessons_completed} · Exam Avg: {st.avg_exam_pct ?? '—'}%</p>
                                  </div>
                                </div>
                                <div className="flex items-center gap-1.5">
                                  <select
                                    className="input bg-mist !py-1 text-[11px]"
                                    value={td}
                                    onChange={e => setTransferDrafts(p => ({ ...p, [st.user_id]: e.target.value }))}
                                  >
                                    {allSectionOptions.filter(o => !(o.grade === sec.grade && o.section === sec.section)).map(o => (
                                      <option key={o.key} value={o.key} disabled={o.full}>{o.label}</option>
                                    ))}
                                  </select>
                                  <button
                                    type="button"
                                    onClick={() => run(() => api(`/admin/students/${st.user_id}/transfer`, {
                                      method: 'POST',
                                      body: { target_grade: Number(tG), target_section: tS },
                                    }), `Transferred ${st.full_name} to Class ${tG} Section ${tS}.`)}
                                    className="btn-outline !py-1 !px-2 text-[11px] shrink-0"
                                  >
                                    <ArrowRightLeft size={12} /> Transfer
                                  </button>
                                </div>
                              </div>
                            )
                          })}
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* 4. Approved Teachers, Add/Remove & Performance */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-2xl font-extrabold text-navy flex items-center gap-2"><Users className="text-teal" /> Teacher Allocation &amp; Performance ({approvedTeachers.length} Approved)</h2>
            <p className="text-xs text-navy/70">Add or remove approved teachers and monitor their assigned sections, student counts, lessons, and grading activity.</p>
          </div>
          <button type="button" onClick={() => setShowAddTeacher(v => !v)} className="btn-primary text-xs">
            <Plus size={15} /> {showAddTeacher ? 'Close Form' : 'Add Approved Teacher'}
          </button>
        </div>

        {showAddTeacher && (
          <form onSubmit={addTeacher} className="card border-2 border-teal grid gap-3 sm:grid-cols-3 text-sm">
            <h3 className="sm:col-span-3 font-extrabold text-navy text-lg">Add New Approved School Educator</h3>
            <input name="full_name" required placeholder="Full name" className="input" />
            <input name="email" type="email" required placeholder="Email address" className="input" />
            <input name="password" type="password" required minLength={8} placeholder="Password (min 8 chars)" className="input" />
            <input name="subjects" defaultValue="Mathematics, Science" required placeholder="Subjects (comma separated)" className="input" />
            <input name="qualifications" defaultValue="B.Ed Special Education, ISL Certified" className="input" />
            <input name="location" placeholder="City, State" className="input" />
            <select name="assign_grade" className="input">
              <option value="">Optional: Assign Class Later</option>
              {[1,2,3,4,5,6,7,8,9,10].map(g => <option key={g} value={g}>Class {g}</option>)}
            </select>
            <select name="assign_section" className="input">
              <option value="A">Section A</option>
              <option value="B">Section B</option>
            </select>
            <button className="btn-primary">Create &amp; Approve Teacher</button>
          </form>
        )}

        <div className="grid gap-4 md:grid-cols-2">
          {approvedTeachers.map(t => (
            <div key={t.user_id} className="card space-y-2.5 text-sm">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-extrabold text-navy">{t.full_name}</h3>
                  <p className="text-xs text-navy/70">{t.email} · {t.isl_level || 'Fluent ISL'}</p>
                </div>
                <button
                  type="button"
                  onClick={() => run(() => api(`/admin/teachers/${t.user_id}`, { method: 'DELETE' }), `Removed ${t.full_name} from active section teaching.`)}
                  className="btn-outline !py-1 !px-2.5 text-xs text-red-700"
                >
                  <Trash2 size={13} /> Remove
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5 text-xs">
                {t.assigned_sections.length === 0 ? (
                  <span className="rounded-full bg-lavender px-2.5 py-0.5 text-lavender-600 font-bold">Unassigned</span>
                ) : t.assigned_sections.map(s => (
                  <span key={`${s.grade}-${s.section}`} className="rounded-full bg-teal-50 text-teal-600 px-2.5 py-0.5 font-bold">
                    Class {s.grade} – Sec {s.section} ({s.enrolled_count}/{s.max_capacity})
                  </span>
                ))}
              </div>
              <div className="grid grid-cols-4 gap-2 rounded-xl bg-mist p-2.5 text-center text-xs">
                <div><p className="text-navy/60">Students</p><p className="font-extrabold text-navy">{t.student_count}</p></div>
                <div><p className="text-navy/60">Lessons</p><p className="font-extrabold text-navy">{t.published_lessons}</p></div>
                <div><p className="text-navy/60">Assign Eval</p><p className="font-extrabold text-teal-600">{t.assignments_evaluated}</p></div>
                <div><p className="text-navy/60">Exam Eval</p><p className="font-extrabold text-teal-600">{t.exams_evaluated}</p></div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
