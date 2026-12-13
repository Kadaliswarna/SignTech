import { useState } from 'react'
import { Link } from 'react-router-dom'
import { BookOpen, Calculator, CheckCircle2, FlaskConical, GraduationCap, Users } from 'lucide-react'

export default function MyClassesPanel({ assignedClasses = [], standards = [] }) {
  const [selectedGrade, setSelectedGrade] = useState('')
  const [selectedSubject, setSelectedSubject] = useState('')

  const visibleStandards = standards.filter(s => !selectedGrade || String(s.grade) === String(selectedGrade))

  return (
    <div className="space-y-8">
      {/* Assigned Classes */}
      <div>
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="text-2xl font-bold text-navy flex items-center gap-2">
              <GraduationCap className="text-teal" /> My Assigned Classes
            </h2>
            <p className="text-sm text-navy/70">Courses assigned to you across Standards 1st to 10th.</p>
          </div>
          <Link to="/school" className="btn-outline !py-2 !px-4 text-sm">Open Student School View</Link>
        </div>

        {assignedClasses.length === 0 ? (
          <p className="card text-navy/70">No school courses are assigned to your account yet. An admin can assign Class 1–10 Maths or Science courses to you.</p>
        ) : (
          <ul className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {assignedClasses.map(c => (
              <li key={c.id} className="card flex flex-col">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="rounded-full bg-teal-50 text-teal-600 px-3 py-1 text-xs font-bold">
                    Class {c.grade} · {c.subject}
                  </span>
                  <span className="text-xs font-semibold text-navy/60 inline-flex items-center gap-1">
                    <Users size={13} /> {c.student_count} student(s)
                  </span>
                </div>
                <h3 className="font-bold text-lg text-navy">{c.title}</h3>
                <p className="text-sm text-navy/75 mt-1">{c.description}</p>
                <div className="mt-4 pt-3 border-t border-navy/10">
                  <p className="text-xs font-bold uppercase text-navy/60 mb-1.5">Lessons ({c.lesson_count})</p>
                  <ul className="space-y-1 text-sm text-navy/80">
                    {(c.lessons || []).map(l => (
                      <li key={l.id} className="truncate">• {l.order_index}. {l.title}</li>
                    ))}
                  </ul>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Standards 1st to 10th & Subjects Directory */}
      <div className="card space-y-5">
        <div>
          <h2 className="text-2xl font-bold text-navy">Class Standards (1st to 10th) &amp; Subjects</h2>
          <p className="text-sm text-navy/70">Filter by standard and subject to inspect curriculum coverage and your assigned classes.</p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setSelectedGrade('')}
            className={`!py-2 !px-3.5 text-sm ${selectedGrade === '' ? 'btn-primary' : 'btn-outline'}`}
          >
            All (1st–10th)
          </button>
          {standards.map(s => (
            <button
              key={s.grade}
              type="button"
              onClick={() => setSelectedGrade(String(s.grade))}
              className={`!py-2 !px-3.5 text-sm ${selectedGrade === String(s.grade) ? 'btn-primary' : 'btn-outline'}`}
            >
              {s.label} {s.assigned_count > 0 && `(${s.assigned_count})`}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap gap-2 pt-2 border-t border-navy/10">
          {[
            ['', 'All Subjects', BookOpen],
            ['Maths', 'Maths', Calculator],
            ['Science', 'Science', FlaskConical],
          ].map(([val, label, Icon]) => (
            <button
              key={label}
              type="button"
              onClick={() => setSelectedSubject(val)}
              className={`!py-2 !px-4 text-sm ${selectedSubject === val ? 'btn-primary' : 'btn-outline'}`}
            >
              <Icon size={15} /> {label}
            </button>
          ))}
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          {visibleStandards.map(s => {
            const courses = (s.courses || []).filter(c => !selectedSubject || c.subject === selectedSubject)
            return (
              <div key={s.grade} className="rounded-2xl border border-navy/10 bg-mist p-4">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <h3 className="font-extrabold text-navy">{s.label}</h3>
                  {s.assigned_count > 0 && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-teal-50 text-teal-600 px-2.5 py-0.5 text-xs font-bold">
                      <CheckCircle2 size={13} /> {s.assigned_count} assigned to you
                    </span>
                  )}
                </div>
                {courses.length === 0 ? (
                  <p className="text-sm text-navy/60">No {selectedSubject || ''} courses added for {s.label} yet.</p>
                ) : (
                  <ul className="space-y-2">
                    {courses.map(c => (
                      <li key={c.id} className="rounded-xl bg-white p-3 border border-navy/10 flex items-center justify-between gap-2 text-sm">
                        <div className="min-w-0">
                          <p className="font-semibold text-navy truncate">{c.title}</p>
                          <p className="text-xs text-navy/65">{c.subject} · {c.lesson_count} lesson(s)</p>
                        </div>
                        {assignedClasses.some(ac => ac.id === c.id) && (
                          <span className="rounded-full bg-lavender px-2.5 py-0.5 text-[11px] font-bold text-lavender-600 shrink-0">
                            Assigned
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
