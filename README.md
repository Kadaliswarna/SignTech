# SignTeach

Inclusive online school platform for Deaf and hard-of-hearing students taught in Indian Sign Language (React + Tailwind frontend, FastAPI backend, PostgreSQL, WebRTC classroom).

## One-Click Free Deploy (Render)
Click below to deploy the full app (Frontend + FastAPI Backend + PostgreSQL) using [`render.yaml`](render.yaml):

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/Kadaliswarna/SignTech)

## Run locally
1. Supabase: create a project, run `backend/schema.sql` then `backend/migrations/002_storage.sql` in the SQL editor.
2. Backend: `cd backend && cp .env.example .env` (fill it in), `python -m venv .venv && source .venv/bin/activate`,
   `pip install -r requirements.txt`, `uvicorn app.main:app --reload` (API docs at http://localhost:8000/docs).
3. Frontend: `cd frontend && cp .env.example .env && npm install && npm run dev` (http://localhost:5173).
4. Tests: `cd backend && pip install pytest && pytest`.
5. Admin: put your email in `ADMIN_EMAILS`, register with it, and an Admin link appears for certificate review.

## Before going live
- **HTTPS everywhere.** Browsers only allow camera/microphone on HTTPS (localhost excepted). Set `FRONTEND_ORIGIN` to your exact https origin and `VITE_API_URL` to the https API URL (the classroom uses `wss://` automatically).
- **Secrets.** Strong random `JWT_SECRET` (`openssl rand -hex 32`). The Supabase service key lives only on the server. Never commit `.env`.
- **Run behind a proxy** with `uvicorn app.main:app --proxy-headers --forwarded-allow-ips='*'` (restrict the allow-list to your proxy) so rate limits see real visitor IPs.
- **TURN server.** The classroom ships with a public STUN server only. Some networks will fail to connect video without a TURN relay (for example a hosted TURN service or coturn). Add it to the `ICE` constant in `frontend/src/pages/Classroom.jsx`.
- **Scaling.** Classroom rooms and rate limits are in memory, so run one backend process, or move both to Redis before running several.
- **Login tokens** are kept in browser storage for simplicity. For stricter security, move to httpOnly cookies with CSRF protection and add a Content-Security-Policy on the frontend host.
- **Supabase:** keep RLS enabled on all tables (the migration does this), turn on database backups, and check the two storage buckets are configured as in the migration.
- **Legal:** have the privacy policy page reviewed, and decide on a data-retention and account-deletion process.

## Not built yet
Email notifications, password reset, account deletion, a calendar-style slot picker (class requests use a free time with a double-booking check), and automated end-to-end tests.
