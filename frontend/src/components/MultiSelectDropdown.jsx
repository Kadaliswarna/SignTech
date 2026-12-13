import { useEffect, useId, useRef, useState } from 'react'
import { Check, ChevronDown, X } from 'lucide-react'

export default function MultiSelectDropdown({ label, placeholder, options, selected, onChange }) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef(null)
  const btnId = useId()

  useEffect(() => {
    const onDocClick = (e) => {
      if (rootRef.current && !rootRef.current.contains(e.target)) setOpen(false)
    }
    const onKey = (e) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onDocClick)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDocClick)
      document.removeEventListener('keydown', onKey)
    }
  }, [])

  const toggle = (val) => {
    if (selected.includes(val)) onChange(selected.filter(x => x !== val))
    else onChange([...selected, val])
  }

  return (
    <div ref={rootRef} className="relative">
      <label htmlFor={btnId} className="block text-sm font-semibold text-navy mb-1">
        {label}
      </label>
      <button
        id={btnId}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen(o => !o)}
        className="input flex items-center justify-between gap-2 text-left"
      >
        <span className={`truncate ${selected.length ? 'text-navy font-medium' : 'text-navy/55'}`}>
          {selected.length ? `${selected.length} selected` : placeholder}
        </span>
        <ChevronDown size={18} className={`text-navy/60 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <ul
          role="listbox"
          aria-multiselectable="true"
          aria-label={label}
          className="absolute z-30 mt-1.5 w-full max-h-60 overflow-y-auto rounded-xl border border-navy/15 bg-white shadow-lg py-1.5"
        >
          {options.map(opt => {
            const active = selected.includes(opt)
            return (
              <li key={opt} role="option" aria-selected={active}>
                <button
                  type="button"
                  onClick={() => toggle(opt)}
                  className={`w-full px-3.5 py-2 text-left text-sm flex items-center justify-between gap-2 transition ${active ? 'bg-teal-50 text-teal-600 font-semibold' : 'text-navy hover:bg-mist'}`}
                >
                  <span>{opt}</span>
                  <span className={`h-4 w-4 rounded border grid place-items-center ${active ? 'border-teal bg-teal text-white' : 'border-navy/25 bg-white'}`}>
                    {active && <Check size={12} />}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}

      {selected.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {selected.map(val => (
            <span
              key={val}
              className="inline-flex items-center gap-1 rounded-full bg-teal-50 border border-teal/20 px-2.5 py-0.5 text-xs font-semibold text-teal-600"
            >
              {val}
              <button
                type="button"
                onClick={() => toggle(val)}
                aria-label={`Remove ${val}`}
                className="hover:text-navy focus:outline-none"
              >
                <X size={13} />
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  )
}
