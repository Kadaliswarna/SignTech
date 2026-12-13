# SignTeach backend (Stage 1: foundation)

1. Create a Supabase project, open SQL editor, run `schema.sql`.
2. `cp .env.example .env` and fill in DATABASE_URL and JWT_SECRET (never commit .env).
3. `python -m venv .venv && source .venv/bin/activate && pip install -r requirements.txt`
4. `uvicorn app.main:app --reload` then open http://localhost:8000/docs

Try: POST /auth/register, POST /auth/login, GET /auth/me (Authorize with the token),
GET /stats/public, GET /educator/ping (403 for non-educators).

Next stages: React frontend + landing page, educator search/filters, job portal, classroom.
