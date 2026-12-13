import { Link } from 'react-router-dom'

const Page = ({ title, children }) => <article className="mx-auto max-w-3xl px-5 py-14"><h1 className="text-4xl font-extrabold mb-6">{title}</h1><div className="space-y-4 leading-relaxed">{children}</div></article>
const H = ({ children }) => <h2 className="text-2xl font-bold pt-4">{children}</h2>

export function About() {
  return <Page title="About SignTeach Online School">
    <p>SignTeach is an independent online school built specifically for Deaf and hard-of-hearing students (Classes 1–10) and qualified Deaf educators, taught primarily in Indian Sign Language (ISL).</p>
    <H>Three Unified Portals</H>
    <ul className="list-disc pl-6 space-y-1">
      <li><strong>Student Portal:</strong> Apply for school admission, track enrollment status, join live ISL classrooms, study visual chapters, submit assignments, take timed exams, and download official report cards.</li>
      <li><strong>Educator Portal:</strong> Submit faculty recruitment applications, manage assigned classes (1st–10th), publish lessons, conduct WebRTC live ISL sessions with synced whiteboard, mark attendance, and evaluate student work.</li>
      <li><strong>Admin Portal:</strong> Review and enroll student admissions, appoint Deaf educators, schedule weekly school timetables, publish exam results, and issue QR-verified certificates &amp; milestone scholarships.</li>
    </ul>
    <H>Our Accessibility Commitment</H>
    <p>No feature relies solely on audio. Classrooms prioritize clear hand and facial visibility, synced digital whiteboards, text chat, visual notifications, captions, keyboard navigation, and adjustable contrast and text size.</p>
    <p><Link to="/register" className="btn-primary">Apply for Admission or Teaching</Link></p>
  </Page>
}

export function Privacy() {
  return <Page title="Privacy Policy">
    <p className="rounded-xl bg-lavender/60 p-4 text-sm"><strong>Draft for review.</strong> This plain-language summary describes how the platform is built. Have it checked by a lawyer and completed with your organisation's details before launch.</p>
    <H>What we collect</H>
    <ul className="list-disc pl-6 space-y-1">
      <li>Account details: name, email, location, account type, and an optional profile photo. Passwords are stored only as salted hashes.</li>
      <li>Educator profiles, applications, class requests, and feedback you submit.</li>
      <li>Files you upload: resumes, certificates, sample lessons and class materials.</li>
    </ul>
    <H>Who can see what</H>
    <ul className="list-disc pl-6 space-y-1">
      <li>Profile details and sample lessons are visible to people using the platform.</li>
      <li>Resumes are visible only to institutions you apply to.</li>
      <li>Certificates are reviewed by platform administrators. Institutions you apply to can see them only if you consent, and you can withdraw consent at any time.</li>
    </ul>
    <H>Classroom</H>
    <p>Video and audio travel directly between participants and are not recorded by the platform. Chat messages and captions are passed along during the session and are not stored. Files shared in class are kept so both participants can open them later.</p>
    <H>Service providers</H>
    <p>Data and files are hosted with Supabase. Video connections may use a STUN/TURN relay service to connect participants.</p>
    <H>Your choices</H>
    <p>You can edit your profile, delete uploaded files, and withdraw certificate consent in your dashboard. To delete your account or ask what we hold about you, contact us at the address in the footer.</p>
  </Page>
}
