import { useEffect, useState } from 'react'
import { Link, NavLink, Outlet } from 'react-router-dom'
import { Accessibility, ArrowRight, BookOpen, GraduationCap, HeartHandshake, Home, Info, LayoutDashboard, Menu, Phone, QrCode, ShieldCheck, UserPlus, Users, X } from 'lucide-react'
import { useAuth } from '../auth.jsx'

const PUBLIC_LINKS = [
  ['Home', '/', Home],
  ['About', '/about', Info],
  ['Programs', '/#programs', BookOpen],
  ['Admissions', '/admissions', GraduationCap],
  ['Become Educator', '/apply-educator', UserPlus],
  ['Contact', '/contact', Phone],
]

const ROLE_LINKS = {
  student: [
    ['Student Portal', '/student', LayoutDashboard],
    ['ISL Curriculum', '/school', BookOpen],
    ['Verify QR', '/verify', QrCode],
  ],
  parent: [
    ['Parent Dashboard', '/parent', Users],
    ['Add Child Admission', '/admissions?mode=parent', GraduationCap],
  ],
  educator: [
    ['Educator Portal', '/educator', LayoutDashboard],
    ['ISL Curriculum', '/school', BookOpen],
  ],
  admin: [
    ['Admin Portal', '/admin', ShieldCheck],
    ['ISL Curriculum', '/school', BookOpen],
    ['Verify QR', '/verify', QrCode],
    ['Sponsor Pool', '/sponsor', HeartHandshake],
  ],
}

export default function Layout() {
  const { user, logout } = useAuth()
  const [open, setOpen] = useState(false)
  const [a11yOpen, setA11yOpen] = useState(false)
  const [largeText, setLargeText] = useState(false)
  const [highContrast, setHighContrast] = useState(false)

  useEffect(() => {
    document.documentElement.classList.toggle('a11y-large', largeText)
  }, [largeText])

  useEffect(() => {
    document.documentElement.classList.toggle('a11y-contrast', highContrast)
  }, [highContrast])

  const roleKey = user ? (user.is_admin ? 'admin' : user.role) : null
  const links = roleKey ? (ROLE_LINKS[roleKey] || PUBLIC_LINKS) : PUBLIC_LINKS
  const homeHref = roleKey ? (roleKey === 'admin' ? '/admin' : `/${user.role}`) : '/'

  const navCls = ({ isActive }) =>
    `relative py-1 transition hover:text-teal ${isActive ? 'text-teal font-semibold after:content-[""] after:absolute after:-bottom-1 after:left-0 after:right-0 after:h-0.5 after:bg-teal after:rounded-full' : 'text-navy/80'}`

  return (<>
    <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:m-2 focus:bg-white focus:p-3 focus:z-50">Skip to content</a>
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-navy/10">
      <nav className="mx-auto max-w-7xl flex items-center justify-between px-5 py-3.5" aria-label="Main">
        <Link to={homeHref} className="flex items-center gap-2.5 font-extrabold text-xl tracking-tight text-navy">
          <GraduationCap className="text-teal" size={28} />
          <span>SignTeach</span>
        </Link>

        <ul className="hidden lg:flex items-center gap-6 text-[15px] font-medium">
          {links.map(([l, h, Icon]) => (
            <li key={l}>
              <NavLink end={h === '/'} className={navCls} to={h}>
                <span className="inline-flex items-center gap-1.5"><Icon size={15} />{l}</span>
              </NavLink>
            </li>
          ))}
        </ul>

        <div className="hidden lg:flex gap-3 items-center relative">
          <button
            type="button"
            onClick={() => setA11yOpen(v => !v)}
            aria-label="Accessibility options"
            aria-expanded={a11yOpen}
            className={`h-9 w-9 rounded-full border grid place-items-center transition focus:outline-none focus:ring-4 focus:ring-teal/25 ${a11yOpen || largeText || highContrast ? 'border-teal bg-teal/10 text-teal' : 'border-navy/20 text-navy hover:border-teal hover:text-teal'}`}
          >
            <Accessibility size={18} />
          </button>

          {a11yOpen && (
            <div className="absolute right-0 top-12 w-60 rounded-2xl border border-navy/10 bg-white p-4 shadow-lg z-50 space-y-3 text-sm">
              <p className="font-bold text-navy">Accessibility</p>
              <label className="flex items-center justify-between gap-2 cursor-pointer">
                <span>Larger text</span>
                <input type="checkbox" checked={largeText} onChange={e => setLargeText(e.target.checked)} className="h-4 w-4 accent-teal" />
              </label>
              <label className="flex items-center justify-between gap-2 cursor-pointer">
                <span>High contrast</span>
                <input type="checkbox" checked={highContrast} onChange={e => setHighContrast(e.target.checked)} className="h-4 w-4 accent-teal" />
              </label>
            </div>
          )}

          {user ? (
            <>
              <span className="rounded-full bg-lavender px-3 py-1 text-xs font-bold capitalize text-lavender-600">
                {user.is_admin ? 'Admin' : user.role}
              </span>
              <button onClick={logout} className="btn-primary !py-2 !px-4 text-sm">Log out</button>
            </>
          ) : (
            <>
              <Link to="/login" className="btn-outline !py-2 !px-5 text-sm">Login</Link>
              <Link to="/admissions" className="btn-primary !py-2 !px-5 text-sm">Apply Now <ArrowRight size={16} /></Link>
            </>
          )}
        </div>

        <button className="lg:hidden p-2" aria-label="Toggle menu" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? <X /> : <Menu />}</button>
      </nav>

      {open && <div className="lg:hidden px-5 pb-4 flex flex-col gap-3 font-medium border-t border-navy/10 pt-3">
        {links.map(([l, h, Icon]) => (
          <Link key={l} to={h} onClick={() => setOpen(false)} className="inline-flex items-center gap-2 py-1"><Icon size={16} className="text-teal" />{l}</Link>
        ))}
        {user ? (
          <button onClick={() => { setOpen(false); logout() }} className="btn-primary">Log out</button>
        ) : (
          <><Link to="/login" onClick={() => setOpen(false)} className="btn-outline">Login</Link><Link to="/admissions" onClick={() => setOpen(false)} className="btn-primary">Apply Now <ArrowRight size={16} /></Link></>
        )}
      </div>}
    </header>
    <main id="main"><Outlet /></main>
    <footer className="bg-navy text-white mt-24"><div className="mx-auto max-w-7xl px-5 py-12 grid gap-8 md:grid-cols-3">
      <div><p className="font-extrabold text-xl flex gap-2 items-center"><GraduationCap className="text-teal" /> SignTeach</p>
        <p className="mt-3 text-white/70">Independent online school for Deaf and hard-of-hearing learners, taught in Indian Sign Language by appointed Deaf educators.</p></div>
      <div><p className="font-semibold mb-2">Contact</p><p className="text-white/70">hello@signteach.example</p></div>
      <div><p className="font-semibold mb-2">Legal &amp; Public</p><p className="text-white/70"><Link to="/about" className="underline hover:text-white">About</Link> · <Link to="/privacy" className="underline hover:text-white">Privacy Policy</Link> · <Link to="/verify" className="underline hover:text-white">Verify QR</Link></p><p className="text-white/70">LinkedIn · Instagram · YouTube</p></div>
    </div><p className="text-center text-white/50 pb-6 text-sm">© {new Date().getFullYear()} SignTeach</p></footer>
  </>)
}
