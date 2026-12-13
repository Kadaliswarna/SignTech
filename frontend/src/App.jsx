import { Navigate, Route, Routes } from 'react-router-dom'
import { useAuth } from './auth.jsx'
import Layout from './components/Layout.jsx'
import Landing from './pages/Landing.jsx'
import Admissions from './pages/Admissions.jsx'
import ApplyEducator from './pages/ApplyEducator.jsx'
import ActivateEducator from './pages/ActivateEducator.jsx'
import Contact from './pages/Contact.jsx'
import { ForgotPassword, Login, Register, ResetPassword } from './pages/Auth.jsx'
import Dashboard from './pages/Dashboard.jsx'
import Classroom from './pages/Classroom.jsx'
import Admin from './pages/Admin.jsx'
import School from './pages/School.jsx'
import VerifyCert from './pages/VerifyCert.jsx'
import SponsorDemo from './pages/SponsorDemo.jsx'
import { About, Privacy } from './pages/Static.jsx'
import ForcePasswordChange from './components/ForcePasswordChange.jsx'

function homeFor(user) {
  if (!user) return '/login'
  return user.is_admin ? '/admin' : `/${user.role}`
}

function Protected({ roles, adminOnly = false, allowAdmin = false, children }) {
  const { user, loading } = useAuth()
  if (loading) return <p className="p-10">Loading…</p>
  if (!user) return <Navigate to="/login" replace />
  if (user.must_change_password) return <ForcePasswordChange />
  if (adminOnly) {
    return user.is_admin ? children : <Navigate to={homeFor(user)} replace />
  }
  if (user.is_admin) {
    if (allowAdmin || (roles && roles.includes('admin'))) return children
    return <Navigate to="/admin" replace />
  }
  if (roles && !roles.includes(user.role)) {
    return <Navigate to={homeFor(user)} replace />
  }
  return children
}

function ModuleRoute({ allow, children }) {
  const { user, loading } = useAuth()
  if (loading) return <p className="p-10">Loading…</p>
  if (!user) return children
  const key = user.is_admin ? 'admin' : user.role
  if (!allow.includes(key)) return <Navigate to={homeFor(user)} replace />
  return children
}

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<Landing />} />
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/reset-password" element={<ResetPassword />} />

        <Route path="/school" element={<ModuleRoute allow={['student', 'educator', 'admin']}><School /></ModuleRoute>} />
        <Route path="/verify" element={<VerifyCert />} />
        <Route path="/verify/:certCode" element={<VerifyCert />} />
        <Route path="/sponsor" element={<ModuleRoute allow={['admin']}><SponsorDemo /></ModuleRoute>} />

        <Route path="/about" element={<About />} />
        <Route path="/privacy" element={<Privacy />} />
        <Route path="/admissions" element={<Admissions />} />
        <Route path="/apply-educator" element={<ApplyEducator />} />
        <Route path="/activate-educator" element={<ActivateEducator />} />
        <Route path="/contact" element={<Contact />} />
        <Route path="/classroom/:id" element={<Protected roles={['student', 'educator']} allowAdmin><Classroom /></Protected>} />
        <Route path="/admin" element={<Protected adminOnly><Admin /></Protected>} />
        <Route path="/student" element={<Protected roles={['student']}><Dashboard role="student" /></Protected>} />
        <Route path="/educator" element={<Protected roles={['educator']}><Dashboard role="educator" /></Protected>} />
        <Route path="/parent" element={<Protected roles={['parent']}><Dashboard role="parent" /></Protected>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  )
}
