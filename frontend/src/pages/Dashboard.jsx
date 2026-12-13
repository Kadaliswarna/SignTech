import { useAuth } from '../auth.jsx'
import StudentPortal from '../components/StudentPortal.jsx'
import EducatorPortal from '../components/EducatorPortal.jsx'
import ParentPortal from '../components/ParentPortal.jsx'
import DeleteAccount from '../components/DeleteAccount.jsx'

export default function Dashboard({ role }) {
  const { user } = useAuth()
  return (
    <section className="mx-auto max-w-7xl px-5 py-10">
      {role === 'educator' ? <EducatorPortal /> : role === 'parent' ? <ParentPortal /> : <StudentPortal user={user} />}
      <DeleteAccount />
    </section>
  )
}
