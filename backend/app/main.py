import hashlib
import secrets
import time
from contextlib import asynccontextmanager
from typing import Literal

import psycopg.errors
from fastapi import Depends, FastAPI, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from pydantic import BaseModel, EmailStr, Field, field_validator, model_validator

from . import chain, mailer
from .core import (FRONTEND_ORIGIN, current_user, hash_password, make_token,
                   pool, require_role, verify_password)


from .ratelimit import limit


@asynccontextmanager
async def lifespan(_):
    pool.open()
    yield
    pool.close()


app = FastAPI(title="SignTeach API", lifespan=lifespan)
_allowed_origins = [o.strip().rstrip("/") for o in FRONTEND_ORIGIN.split(",") if o.strip()]
app.add_middleware(CORSMiddleware, allow_origins=_allowed_origins,
                   allow_methods=["*"], allow_headers=["*"])


@app.get("/health")
def api_health():
    return {"ok": True, "service": "signteach-api"}


@app.middleware("http")
async def security_headers(request, call_next):
    resp = await call_next(request)
    resp.headers.update({"X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer", "X-Frame-Options": "DENY"})
    return resp


def _check_pw_bytes(v: str) -> str:
    if len(v.encode()) > 72:  # bcrypt only uses the first 72 bytes; refuse rather than silently truncate
        raise ValueError("Password is too long (72 bytes maximum)")
    return v


class RegisterIn(BaseModel):
    full_name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    role: Literal["educator", "student", "parent"]
    phone: str | None = Field(None, max_length=40)
    dob: str | None = Field(None, max_length=32)
    location: str | None = Field(None, max_length=120)
    avatar_url: str | None = None
    relationship: str | None = Field("Parent / Guardian", max_length=60)
    # Educator recruitment fields
    qualifications: list[str] = []
    subjects: list[str] = []
    experience_years: int = Field(0, ge=0, le=60)
    sign_language: str | None = Field("Indian Sign Language (ISL)", max_length=120)
    isl_level: str | None = Field(None, max_length=80)
    spoken_languages: list[str] = []
    # Student admission fields
    age: int | None = Field(None, ge=5, le=120)
    parent_consent: bool = False
    parent_name: str | None = Field(None, max_length=120)
    parent_contact: str | None = Field(None, max_length=160)
    address: str | None = Field(None, max_length=300)
    previous_school: str | None = Field(None, max_length=160)
    previous_education: str | None = Field(None, max_length=200)
    applying_grade: int | None = Field(None, ge=1, le=10)
    learning_interests: list[str] = []
    preferred_sign_language: str | None = Field("Indian Sign Language (ISL)", max_length=120)
    accessibility_prefs: list[str] = []

    @field_validator("password")
    @classmethod
    def _pw_bytes(cls, v: str) -> str:
        return _check_pw_bytes(v)

    @model_validator(mode="after")
    def _check_minor_consent(self):
        if self.role == "student" and self.age is not None and self.age < 18:
            if not self.parent_consent:
                raise ValueError("Parent or guardian consent is required for students under 18")
            if not (self.parent_name and self.parent_name.strip()) or not (self.parent_contact and self.parent_contact.strip()):
                raise ValueError("Parent/guardian name and contact are required for students under 18")
        return self


class LoginIn(BaseModel):
    email: EmailStr
    password: str
    remember_me: bool = False


class ForgotPasswordIn(BaseModel):
    email: EmailStr


class ResetPasswordIn(BaseModel):
    token: str = Field(min_length=10, max_length=256)
    new_password: str = Field(min_length=8, max_length=128)

    @field_validator("new_password")
    @classmethod
    def _pw_bytes(cls, v: str) -> str:
        return _check_pw_bytes(v)


DASHBOARD = {"educator": "/educator", "student": "/student", "parent": "/parent", "institution": "/admin"}


def _parse_dob(raw: str | None):
    if not raw or not raw.strip():
        return None
    try:
        return _dt.date.fromisoformat(raw.strip()[:10])
    except ValueError:
        return None


@app.post("/auth/register", status_code=201, dependencies=[Depends(limit("register", 10, 3600))])
def register(body: RegisterIn):
    clean = lambda xs: [x.strip() for x in xs if x.strip()]
    display_name = body.full_name.strip()
    dob_val = _parse_dob(body.dob)
    try:
        with pool.connection() as conn:
            user = conn.execute(
                """insert into users (full_name,email,password_hash,role,phone,location,avatar_url)
                   values (%s,%s,%s,%s,%s,%s,%s) returning id, role""",
                (display_name, body.email.lower(), hash_password(body.password),
                 body.role, body.phone.strip() if body.phone else None,
                 body.location.strip() if body.location else None, body.avatar_url),
            ).fetchone()
            if body.role == "educator":
                conn.execute(
                    """insert into educator_profiles
                       (user_id, dob, qualifications, experience_years, subjects, sign_language, isl_level,
                        spoken_languages, recruitment_status)
                       values (%s,%s,%s,%s,%s,%s,%s,%s,'submitted')""",
                    (user["id"], dob_val, Jsonb(clean(body.qualifications)), body.experience_years,
                     clean(body.subjects), body.sign_language or "Indian Sign Language (ISL)",
                     body.isl_level, clean(body.spoken_languages)),
                )
            elif body.role == "student":
                app_id = f"ST-{_dt.datetime.now(_dt.timezone.utc).year}-{secrets.token_hex(3).upper()}"
                conn.execute(
                    """insert into student_profiles
                       (user_id, application_id, dob, age, parent_consent, parent_name, parent_contact,
                        address, previous_school, previous_education, applying_grade, section, admission_status,
                        learning_interests, preferred_sign_language, accessibility_prefs)
                       values (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,'A','pending_allocation',%s,%s,%s)""",
                    (user["id"], app_id, dob_val, body.age, body.parent_consent,
                     body.parent_name.strip() if body.parent_name else None,
                     body.parent_contact.strip() if body.parent_contact else None,
                     body.address.strip() if body.address else None,
                     body.previous_school.strip() if body.previous_school else None,
                     body.previous_education.strip() if body.previous_education else None,
                     body.applying_grade or 1,
                     clean(body.learning_interests),
                     body.preferred_sign_language or "Indian Sign Language (ISL)",
                     Jsonb(clean(body.accessibility_prefs))),
                )
            elif body.role == "parent":
                conn.execute(
                    """insert into parent_profiles (user_id, relationship, address)
                       values (%s,%s,%s)""",
                    (user["id"], (body.relationship or "Parent / Guardian").strip(),
                     body.address.strip() if body.address else None),
                )
    except psycopg.errors.UniqueViolation:
        raise HTTPException(409, "An account with this email already exists")
    uid = str(user["id"])
    return {"token": make_token(uid, body.role), "role": body.role, "is_admin": False, "must_change_password": False, "redirect": DASHBOARD[body.role]}


@app.post("/auth/login", dependencies=[Depends(limit("login", 10, 60))])
def login(body: LoginIn):
    with pool.connection() as conn:
        user = conn.execute(
            "select id, email, role, password_hash, must_change_password, account_active from users where email=%s",
            (body.email.lower(),),
        ).fetchone()
    if not user or not verify_password(body.password, user["password_hash"]):
        raise HTTPException(401, "Incorrect email or password")
    if not user.get("account_active", True):
        raise HTTPException(403, "Your account is awaiting activation. Please use the activation link sent to your email.")
    admin_flag = _is_admin({"email": user["email"]})
    return {
        "token": make_token(str(user["id"]), user["role"], remember_me=body.remember_me),
        "role": user["role"],
        "is_admin": admin_flag,
        "must_change_password": bool(user.get("must_change_password", False)),
        "redirect": "/admin" if admin_flag else DASHBOARD.get(user["role"], "/student"),
    }


@app.post("/auth/forgot-password", dependencies=[Depends(limit("forgot", 5, 900))])
def forgot_password(body: ForgotPasswordIn):
    email = body.email.lower()
    with pool.connection() as conn:
        user = conn.execute("select id, full_name, email from users where email=%s", (email,)).fetchone()
        if user:
            raw = secrets.token_urlsafe(32)
            token_hash = hashlib.sha256(raw.encode()).hexdigest()
            expires = _dt.datetime.now(_dt.timezone.utc) + _dt.timedelta(minutes=30)
            conn.execute("delete from password_resets where user_id=%s", (user["id"],))
            conn.execute(
                "insert into password_resets (token_hash, user_id, expires_at) values (%s,%s,%s)",
                (token_hash, user["id"], expires),
            )
            link = f"{FRONTEND_ORIGIN}/reset-password?token={raw}"
            mailer.send(
                user["email"],
                "Reset your SignTeach password",
                f"Hello {user['full_name']},\n\nUse this link within 30 minutes to reset your password:\n{link}\n",
            )
    return {"ok": True, "message": "If an account exists for that email, a password reset link has been sent."}


@app.post("/auth/reset-password", dependencies=[Depends(limit("reset", 10, 900))])
def reset_password(body: ResetPasswordIn):
    token_hash = hashlib.sha256(body.token.encode()).hexdigest()
    now = _dt.datetime.now(_dt.timezone.utc)
    with pool.connection() as conn:
        row = conn.execute(
            "select user_id from password_resets where token_hash=%s and expires_at > %s",
            (token_hash, now),
        ).fetchone()
        if not row:
            raise HTTPException(400, "Invalid or expired reset link. Please request a new one.")
        conn.execute(
            "update users set password_hash=%s, password_changed_at=now() where id=%s",
            (hash_password(body.new_password), row["user_id"]),
        )
        conn.execute("delete from password_resets where user_id=%s", (row["user_id"],))
    return {"ok": True}


class ChangePasswordIn(BaseModel):
    current_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(min_length=8, max_length=128)

    @field_validator("new_password")
    @classmethod
    def _pw_bytes(cls, v: str) -> str:
        return _check_pw_bytes(v)


@app.post("/auth/change-password")
def change_password(body: ChangePasswordIn, user: dict = Depends(current_user)):
    with pool.connection() as conn:
        row = conn.execute("select password_hash from users where id=%s", (user["id"],)).fetchone()
        if not row or not verify_password(body.current_password, row["password_hash"]):
            raise HTTPException(401, "Current password is incorrect")
        conn.execute(
            "update users set password_hash=%s, must_change_password=false, password_changed_at=now() where id=%s",
            (hash_password(body.new_password), user["id"]),
        )
    return {"ok": True, "token": make_token(user["id"], user["role"])}


class DeleteAccountIn(BaseModel):
    password: str = Field(min_length=1, max_length=128)


@app.get("/auth/me")
def me(user: dict = Depends(current_user)):
    return {**user, "is_admin": _is_admin(user)}


@app.delete("/auth/me")
def delete_account(body: DeleteAccountIn, user: dict = Depends(current_user)):
    with pool.connection() as conn:
        row = conn.execute("select password_hash from users where id=%s", (user["id"],)).fetchone()
        if not row or not verify_password(body.password, row["password_hash"]):
            raise HTTPException(401, "Incorrect password")
        files = conn.execute("select bucket, path from files where owner_id=%s", (user["id"],)).fetchall()
        for f in files:
            try:
                storage.remove(f["bucket"], f["path"])
            except Exception:
                pass
        conn.execute("delete from users where id=%s", (user["id"],))
    return {"ok": True}


@app.get("/stats/public")
def public_stats():
    """Landing-page school statistics straight from PostgreSQL."""
    with pool.connection() as conn:
        row = conn.execute(
            """select
                 (select count(*) from educator_profiles where recruitment_status in ('appointed','active') or school_approved) as educators,
                 (select count(*) from student_profiles where admission_status = 'enrolled') as students,
                 (select count(*) from courses where is_published) as courses,
                 (select count(*) from lessons where status = 'published') as lessons"""
        ).fetchone()
    return row


@app.get("/educator/ping")
def educator_ping(user: dict = Depends(require_role("educator"))):
    return {"ok": True, "user": user["full_name"]}


# ---------- Stage 3: educator profiles, search, class requests, feedback ----------
import datetime as _dt
import json as _json
import uuid

from psycopg.types.json import Jsonb


class EduProfileIn(BaseModel):
    full_name: str | None = Field(None, min_length=2, max_length=120)
    phone: str | None = Field(None, max_length=40)
    headline: str | None = Field(None, max_length=160)
    bio: str | None = Field(None, max_length=3000)
    location: str | None = Field(None, max_length=120)
    qualifications: list[str] = []
    experience_years: int = Field(0, ge=0, le=60)
    subjects: list[str] = []
    sign_language: str | None = Field(None, max_length=120)
    isl_level: str | None = Field(None, max_length=80)
    spoken_languages: list[str] = []
    previous_experience: str | None = Field(None, max_length=3000)
    intro_video_url: str | None = Field(None, max_length=500)
    teaching_mode: Literal["online", "offline", "both"] = "both"
    availability: list[str] = []
    time_slots: str | None = Field(None, max_length=200)
    hourly_fee: int | None = Field(None, ge=0, le=100000)
    currency: Literal["USD", "INR", "EUR", "GBP"] = "USD"


_EDU_SELECT = """select u.id::text as id, u.full_name, u.email, u.phone, u.location, u.avatar_url,
    e.dob, e.headline, e.bio, e.qualifications, e.experience_years, e.subjects, e.sign_language, e.isl_level,
    e.spoken_languages, e.previous_experience, e.intro_video_url, e.live_class_url, e.school_approved,
    e.recruitment_status, e.teaching_mode::text as teaching_mode, e.availability, e.time_slots, e.hourly_fee, e.currency,
    e.is_demo, e.verification::text as verification,
    0 as rating
  from educator_profiles e join users u on u.id = e.user_id"""


@app.get("/educator/profile")
def my_profile(user: dict = Depends(require_role("educator"))):
    with pool.connection() as conn:
        return conn.execute(_EDU_SELECT + " where u.id = %s", (user["id"],)).fetchone()


@app.put("/educator/profile")
def save_profile(body: EduProfileIn, user: dict = Depends(require_role("educator"))):
    clean = lambda xs: [x.strip() for x in xs if x.strip()]
    with pool.connection() as conn:
        if body.full_name is not None:
            conn.execute("update users set full_name=%s where id=%s", (body.full_name.strip(), user["id"]))
        if body.phone is not None:
            conn.execute("update users set phone=%s where id=%s", (body.phone.strip() or None, user["id"]))
        if body.location is not None:
            conn.execute("update users set location=%s where id=%s", (body.location.strip() or None, user["id"]))
        conn.execute(
            """update educator_profiles set headline=%s, bio=%s, qualifications=%s, experience_years=%s,
               subjects=%s, sign_language=%s, isl_level=%s, spoken_languages=%s,
               previous_experience=%s, intro_video_url=%s, teaching_mode=%s::teach_mode,
               availability=%s, time_slots=%s, hourly_fee=%s, currency=%s
               where user_id=%s""",
            (body.headline, body.bio, Jsonb(clean(body.qualifications)), body.experience_years,
             clean(body.subjects), body.sign_language, body.isl_level, clean(body.spoken_languages),
             body.previous_experience, body.intro_video_url, body.teaching_mode,
             Jsonb(clean(body.availability)), body.time_slots, body.hourly_fee, body.currency, user["id"]))
    return {"ok": True}


def _profile_completion(row: dict, files: list[dict]) -> dict:
    kinds = {f["kind"] for f in files}
    checks = [
        ("Full name", bool(row.get("full_name"))),
        ("Phone number", bool(row.get("phone"))),
        ("Location", bool(row.get("location"))),
        ("Profile photograph", bool(row.get("avatar_url"))),
        ("Professional headline", bool(row.get("headline"))),
        ("About me", bool(row.get("bio"))),
        ("Educational qualifications", bool(row.get("qualifications"))),
        ("Teaching subjects", bool(row.get("subjects"))),
        ("ISL proficiency level", bool(row.get("isl_level"))),
        ("Languages known", bool(row.get("spoken_languages"))),
        ("Previous teaching experience", bool(row.get("previous_experience"))),
        ("Teaching certificate", "certificate" in kinds),
        ("Resume upload", "resume" in kinds),
        ("ISL introduction video", bool(row.get("intro_video_url")) or ("intro_video" in kinds)),
    ]
    done = sum(1 for _, ok in checks if ok)
    missing = [label for label, ok in checks if not ok]
    pct = round((done / len(checks)) * 100)
    return {"percent": pct, "completed": done, "total": len(checks), "missing": missing}


@app.get("/educator/portal")
def educator_portal(user: dict = Depends(require_role("educator"))):
    uid = user["id"]
    with pool.connection() as conn:
        prof = conn.execute(_EDU_SELECT + " where u.id = %s", (uid,)).fetchone()
        files = conn.execute(
            "select id::text as id, kind, filename, review_status from files where owner_id=%s and uploaded order by created_at desc",
            (uid,),
        ).fetchall()
        assigned_courses = conn.execute(
            """select c.id::text as id, c.grade, c.subject, c.title, c.description, c.is_published,
                      (select count(*) from lessons l where l.course_id = c.id) as lesson_count,
                      (select count(distinct sp.student_id) from student_progress sp
                         join lessons l on l.id = sp.lesson_id where l.course_id = c.id) as student_count
               from courses c where c.teacher_id = %s order by c.grade asc, c.subject asc""",
            (uid,),
        ).fetchall()
        all_courses = conn.execute(
            """select c.id::text as id, c.grade, c.subject, c.title, c.teacher_id::text as teacher_id,
                      (select count(*) from lessons l where l.course_id = c.id) as lesson_count
               from courses c where c.is_published = true order by c.grade asc, c.subject asc"""
        ).fetchall()
        if assigned_courses:
            cids = [c["id"] for c in assigned_courses]
            all_lessons = conn.execute(
                "select id::text as id, course_id::text as course_id, title, order_index from lessons where course_id::text = any(%s) order by order_index",
                (cids,),
            ).fetchall()
            by_course: dict[str, list] = {}
            for l in all_lessons:
                by_course.setdefault(l["course_id"], []).append(l)
            for c in assigned_courses:
                c["lessons"] = by_course.get(c["id"], [])

        pending_evals = conn.execute(
            """select sp.id::text as id, u.full_name as student_name, co.title as course_title,
                      co.grade, co.subject, l.title as lesson_title, sp.quiz_score, sp.quiz_passed,
                      sp.teacher_feedback, sp.reviewed, sp.updated_at
               from student_progress sp
               join users u on u.id = sp.student_id
               join lessons l on l.id = sp.lesson_id
               join courses co on co.id = l.course_id
               where co.teacher_id = %s and sp.reviewed = false
               order by sp.updated_at desc limit 20""",
            (uid,),
        ).fetchall()

        recent_activities = conn.execute(
            """select u.full_name as student_name, co.title as course_title, l.title as lesson_title,
                      sp.video_completed, sp.quiz_score, sp.quiz_passed, sp.reviewed, sp.updated_at
               from student_progress sp
               join users u on u.id = sp.student_id
               join lessons l on l.id = sp.lesson_id
               join courses co on co.id = l.course_id
               where co.teacher_id = %s
               order by sp.updated_at desc limit 10""",
            (uid,),
        ).fetchall()

        requests = conn.execute(
            """select c.id::text as id, c.subject, c.message, c.scheduled_at, c.status::text as status,
                      c.created_at, u.id::text as student_id, u.full_name as student_name
               from class_requests c join users u on u.id = c.student_id
               where c.educator_id = %s order by c.scheduled_at asc nulls last, c.created_at desc""",
            (uid,),
        ).fetchall()

        apps = conn.execute(
            """select a.status::text as status, j.title, a.created_at
               from applications a join jobs j on j.id = a.job_id
               where a.educator_id = %s order by a.created_at desc limit 5""",
            (uid,),
        ).fetchall()

    now = _dt.datetime.now(_dt.timezone.utc)
    upcoming_classes = [
        r for r in requests
        if r["status"] == "accepted" and (
            not r["scheduled_at"]
            or (r["scheduled_at"] if r["scheduled_at"].tzinfo else r["scheduled_at"].replace(tzinfo=_dt.timezone.utc)) >= now - _dt.timedelta(hours=1)
        )
    ]
    pending_requests = [r for r in requests if r["status"] == "pending"]
    enrolled_ids = {c["student_id"] for c in requests if c["status"] in ("accepted", "completed")}
    total_enrolled = max(
        sum(c["student_count"] for c in assigned_courses),
        len(enrolled_ids),
    )
    published_lessons = sum(c["lesson_count"] for c in assigned_courses)

    # Build 1st to 10th standards matrix
    ordinals = {1: "1st", 2: "2nd", 3: "3rd", 4: "4th", 5: "5th", 6: "6th", 7: "7th", 8: "8th", 9: "9th", 10: "10th"}
    standards = []
    for g in range(1, 11):
        g_courses = [c for c in all_courses if c["grade"] == g]
        standards.append({
            "grade": g,
            "label": f"{ordinals[g]} Standard",
            "assigned_count": sum(1 for c in g_courses if c["teacher_id"] == uid),
            "total_courses": len(g_courses),
            "courses": g_courses,
        })

    notifications = []
    if not prof.get("school_approved"):
        notifications.append({"kind": "info", "text": "Your teacher account is awaiting Admin school approval for on-chain certification."})
    for r in pending_requests[:3]:
        notifications.append({"kind": "request", "text": f"New class request from {r['student_name']}: {r['subject'] or 'General ISL tutoring'}."})
    for e in pending_evals[:3]:
        notifications.append({"kind": "eval", "text": f"{e['student_name']} completed '{e['lesson_title']}' quiz ({e['quiz_score']}%) — awaiting your review."})
    for a in apps[:2]:
        notifications.append({"kind": "job", "text": f"Application for '{a['title']}' is currently {a['status'].replace('_', ' ')}."})

    return {
        "profile": prof,
        "profile_completion": _profile_completion(prof, files),
        "stats": {
            "assigned_classes": len(assigned_courses),
            "enrolled_students": total_enrolled,
            "published_lessons": published_lessons,
            "upcoming_live_classes": len(upcoming_classes) + (1 if prof.get("live_class_url") else 0),
            "pending_evaluations": len(pending_evals) + len(pending_requests),
        },
        "assigned_classes": assigned_courses,
        "standards": standards,
        "pending_evaluations": pending_evals,
        "upcoming_schedule": upcoming_classes,
        "recent_activities": recent_activities,
        "notifications": notifications,
    }


class ProgressReviewIn(BaseModel):
    teacher_feedback: str = Field(min_length=2, max_length=1000)


@app.patch("/teacher/progress/{pid}/review")
def review_student_progress(pid: uuid.UUID, body: ProgressReviewIn, user: dict = Depends(require_role("educator"))):
    with pool.connection() as conn:
        cur = conn.execute(
            """update student_progress sp
               set teacher_feedback=%s, reviewed=true, updated_at=now()
               from lessons l join courses c on c.id = l.course_id
               where sp.id=%s and sp.lesson_id = l.id and c.teacher_id=%s""",
            (body.teacher_feedback.strip(), pid, user["id"]),
        )
        if cur.rowcount == 0:
            raise HTTPException(404, "Submission not found in your classes")
    return {"ok": True}


# ---------- Stage 5: Live ISL Virtual Classroom (WebRTC + Whiteboard + Captions + Chat) ----------
import asyncio

from fastapi import WebSocket, WebSocketDisconnect

from .core import user_from_token

# In-memory rooms: room_key -> {user_id: {"ws": WebSocket, "name": str, "role": str}}
rooms: dict[str, dict[str, dict]] = {}


def _clip(v, n: int) -> str:
    return v[:n] if isinstance(v, str) else ""


def _class_access(rid: str, user: dict) -> bool:
    uid = user["id"]
    if _is_admin(user):
        return True
    course_id = rid[7:] if rid.startswith("course-") else rid
    try:
        parsed = uuid.UUID(course_id)
    except ValueError:
        return False
    with pool.connection() as conn:
        co = conn.execute(
            "select id, grade, section, teacher_id::text as tid from courses where id=%s",
            (parsed,),
        ).fetchone()
        if co:
            if co["tid"] == uid:
                return True
            if user["role"] == "student":
                sp = conn.execute(
                    "select admission_status, applying_grade, section from student_profiles where user_id=%s",
                    (uid,),
                ).fetchone()
                if sp and sp["admission_status"] == "enrolled" and (sp["applying_grade"] or 8) == co["grade"]:
                    return (not co["section"]) or (not sp["section"]) or (co["section"] == sp["section"])
            return False
        # Legacy fallback for UUID class_requests
        row = conn.execute(
            "select student_id::text as s, educator_id::text as e, status::text as st from class_requests where id=%s",
            (parsed,),
        ).fetchone()
        return bool(row) and uid in (row["s"], row["e"]) and row["st"] == "accepted"


async def _broadcast_participants(key: str):
    room = rooms.get(key, {})
    roster = [{"id": uid, "name": info["name"], "role": info["role"]} for uid, info in room.items()]
    for info in list(room.values()):
        try:
            await info["ws"].send_json({"type": "participants", "list": roster})
        except Exception:
            pass


@app.websocket("/ws/classroom/{rid}")
async def classroom(ws: WebSocket, rid: str):
    if ws.headers.get("origin") not in (None, FRONTEND_ORIGIN):
        await ws.close(4403)
        return
    await ws.accept()
    key, user = rid, None
    try:
        # Token is sent as the first message so it never appears in URLs or server logs.
        first = await asyncio.wait_for(ws.receive_json(), timeout=10)
        if first.get("type") == "auth":
            user = await asyncio.to_thread(user_from_token, str(first.get("token", "")))
        if not user:
            await ws.close(4401)
            return
        if not await asyncio.to_thread(_class_access, rid, user):
            await ws.close(4403)
            return
        room = rooms.setdefault(key, {})
        old = room.get(user["id"])
        role_label = "admin" if _is_admin(user) else user["role"]
        room[user["id"]] = {"ws": ws, "name": user["full_name"], "role": role_label}
        if old:
            try:
                await old["ws"].close(4409)
            except Exception:
                pass
        peers = [info["ws"] for uid, info in room.items() if uid != user["id"]]
        roster = [{"id": uid, "name": info["name"], "role": info["role"]} for uid, info in room.items()]
        await ws.send_json({"type": "joined", "self_id": user["id"], "peers": len(peers), "participants": roster})
        for uid, info in list(room.items()):
            if uid != user["id"]:
                await info["ws"].send_json({"type": "peer-joined", "id": user["id"], "name": user["full_name"], "role": role_label})
        await _broadcast_participants(key)
        while True:
            try:
                m = await ws.receive_json()
            except ValueError:
                continue
            t = m.get("type") if isinstance(m, dict) else None
            target = m.get("target")
            if t in ("offer", "answer", "ice"):
                out = {"type": t, "data": m.get("data")}
            elif t == "chat":
                text = _clip(m.get("text"), 1000).strip()
                if not text:
                    continue
                out = {"type": "chat", "text": text}
            elif t == "caption":
                out = {"type": "caption", "text": _clip(m.get("text"), 500), "final": bool(m.get("final"))}
            elif t == "whiteboard":
                out = {"type": "whiteboard", "action": m.get("action"), "stroke": m.get("stroke")}
            elif t == "hand":
                out = {"type": "hand", "raised": bool(m.get("raised"))}
            elif t == "screen":
                out = {"type": "screen", "sharing": bool(m.get("sharing"))}
            elif t == "material":
                url, title, fid = m.get("url"), _clip(m.get("title"), 120).strip(), m.get("file_id")
                if fid is not None:
                    try:
                        fid = str(uuid.UUID(str(fid)))
                    except ValueError:
                        continue
                elif not (isinstance(url, str) and url.startswith(("https://", "http://"))):
                    continue
                if not title:
                    continue
                out = {"type": "material", "title": title, "url": None if fid else url[:500], "file_id": fid}
            else:
                continue
            out["from"] = user["full_name"]
            out["from_id"] = user["id"]
            out["role"] = role_label
            current_room = rooms.get(key, {})
            if target and target in current_room and target != user["id"]:
                await current_room[target]["ws"].send_json(out)
            else:
                for uid, info in list(current_room.items()):
                    if uid != user["id"]:
                        await info["ws"].send_json(out)
    except (WebSocketDisconnect, asyncio.TimeoutError, RuntimeError):
        pass
    finally:
        if user and rooms.get(key, {}).get(user["id"], {}).get("ws") is ws:
            del rooms[key][user["id"]]
            for info in list(rooms[key].values()):
                try:
                    await info["ws"].send_json({"type": "peer-left", "id": user["id"], "name": user["full_name"]})
                except Exception:
                    pass
            if not rooms[key]:
                rooms.pop(key, None)
            else:
                await _broadcast_participants(key)


# ---------- Stage 6: file storage (Supabase Storage via signed URLs) ----------
import os
import re

from . import storage

ADMIN_EMAILS = {e.strip().lower() for e in (os.getenv("ADMIN_EMAILS") or "admin@signteach.example").split(",") if e.strip()}
_ANY = ("student", "educator", "institution", "parent")
_MEDIA = {"application/pdf", "video/mp4", "video/webm", "image/png", "image/jpeg"}
# kind -> (bucket, allowed content types, max MB, roles allowed to upload)
RULES = {
    "avatar": ("avatars", {"image/png", "image/jpeg", "image/webp"}, 2, _ANY),
    "resume": ("private-files", {"application/pdf"}, 5, ("educator",)),
    "certificate": ("private-files", {"application/pdf", "image/png", "image/jpeg"}, 5, ("educator",)),
    "lesson": ("private-files", _MEDIA, 25, ("educator",)),
    "intro_video": ("avatars", {"video/mp4", "video/webm"}, 25, ("educator",)),
    "material": ("private-files", _MEDIA, 25, _ANY),
    "admission_doc": ("private-files", _MEDIA, 10, ("student", "parent")),
    "assignment": ("private-files", _MEDIA, 15, ("educator",)),
    "submission": ("private-files", _MEDIA, 15, ("student",)),
}


def _is_admin(user: dict) -> bool:
    return user.get("email", "").lower() in ADMIN_EMAILS


def require_admin(user: dict = Depends(current_user)) -> dict:
    if not _is_admin(user):
        raise HTTPException(403, "Admins only")
    return user


class UploadIn(BaseModel):
    kind: Literal["avatar", "resume", "certificate", "lesson", "intro_video", "material", "admission_doc", "assignment", "submission"]
    filename: str = Field(min_length=1, max_length=200)
    content_type: str
    size_bytes: int = Field(gt=0)
    class_request_id: uuid.UUID | None = None
    consent_share: bool = False


class ConsentIn(BaseModel):
    consent_share: bool


class ReviewIn(BaseModel):
    status: Literal["verified", "rejected"]


def _file_out(f: dict) -> dict:
    return {"id": str(f["id"]), "kind": f["kind"], "filename": f["filename"],
            "review_status": f.get("review_status"), "consent_share": f.get("consent_share", False)}


def _in_class(conn, rid, uid) -> bool:
    return conn.execute("select 1 from class_requests where id=%s and (student_id=%s or educator_id=%s)",
                        (rid, uid, uid)).fetchone() is not None


def _can_read(conn, user: dict, f: dict) -> bool:
    uid = user["id"]
    if str(f["owner_id"]) == uid or _is_admin(user) or f["kind"] in ("avatar", "lesson", "intro_video", "assignment", "material"):
        return True
    if f["kind"] == "submission" and user["role"] == "educator":
        return True
    return False


@app.post("/files/upload-url", status_code=201, dependencies=[Depends(limit("upload", 40, 3600))])
def files_upload_url(body: UploadIn, user: dict = Depends(current_user)):
    bucket, types, max_mb, roles = RULES[body.kind]
    if user["role"] not in roles and not _is_admin(user):
        raise HTTPException(403, "Your account type cannot upload this kind of file")
    if body.content_type not in types:
        raise HTTPException(415, "This file type is not allowed here")
    if body.size_bytes > max_mb * 1024 * 1024:
        raise HTTPException(413, f"File too large (max {max_mb} MB)")
    fid = uuid.uuid4()
    path = f"{user['id']}/{fid}-{re.sub(r'[^A-Za-z0-9._-]', '_', body.filename)[-100:]}"
    with pool.connection() as conn:
        conn.execute(
            """insert into files (id, owner_id, kind, bucket, path, filename, content_type, size_bytes,
                                  class_request_id, consent_share, review_status) values (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)""",
            (fid, user["id"], body.kind, bucket, path, body.filename[:200], body.content_type, body.size_bytes,
             body.class_request_id if body.kind == "material" else None,
             body.consent_share and body.kind == "certificate", "pending" if body.kind == "certificate" else None))
    return {"file_id": str(fid), "upload_url": storage.signed_upload(bucket, path)}


@app.post("/files/{fid}/confirm")
def files_confirm(fid: uuid.UUID, user: dict = Depends(current_user)):
    with pool.connection() as conn:
        f = conn.execute("select * from files where id=%s and owner_id=%s", (fid, user["id"])).fetchone()
        if not f:
            raise HTTPException(404, "File not found")
        if not storage.exists(f["bucket"], f["path"]):
            raise HTTPException(409, "The upload did not arrive. Please try again.")
        conn.execute("update files set uploaded=true where id=%s", (fid,))
        if f["kind"] == "avatar":
            for o in conn.execute("select id, bucket, path from files where owner_id=%s and kind='avatar' and id<>%s",
                                  (user["id"], fid)).fetchall():
                storage.remove(o["bucket"], o["path"])
                conn.execute("delete from files where id=%s", (o["id"],))
            conn.execute("update users set avatar_url=%s where id=%s", (storage.public_url(f["bucket"], f["path"]), user["id"]))
        if f["kind"] == "certificate":
            conn.execute("update educator_profiles set verification='pending' where user_id=%s and verification in ('unverified','rejected')",
                         (user["id"],))
        if f["kind"] == "intro_video":
            for o in conn.execute("select id, bucket, path from files where owner_id=%s and kind='intro_video' and id<>%s",
                                  (user["id"], fid)).fetchall():
                storage.remove(o["bucket"], o["path"])
                conn.execute("delete from files where id=%s", (o["id"],))
            conn.execute("update educator_profiles set intro_video_url=%s where user_id=%s",
                         (storage.public_url(f["bucket"], f["path"]), user["id"]))
    return _file_out(f)


@app.put("/files/local-upload")
async def local_upload(bucket: str, path: str, exp: int, sig: str, request: Request):
    if storage.is_supabase_configured():
        raise HTTPException(404, "Not found")
    if exp < int(time.time()) or not storage.verify_sig(f"up:{bucket}:{path}:{exp}", sig):
        raise HTTPException(403, "Invalid or expired upload link")
    dest = storage.local_file_path(bucket, path)
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_bytes(await request.body())
    return {"ok": True}


@app.get("/files/local-download")
def local_download(bucket: str, path: str, exp: int, sig: str):
    if storage.is_supabase_configured():
        raise HTTPException(404, "Not found")
    if exp < int(time.time()) or not storage.verify_sig(f"dl:{bucket}:{path}:{exp}", sig):
        raise HTTPException(403, "Invalid or expired download link")
    p = storage.local_file_path(bucket, path)
    if not p.is_file():
        raise HTTPException(404, "File not found")
    return FileResponse(p)


@app.get("/files/local-public")
def local_public(bucket: str, path: str):
    if storage.is_supabase_configured() or bucket != "avatars":
        raise HTTPException(404, "Not found")
    p = storage.local_file_path(bucket, path)
    if not p.is_file():
        raise HTTPException(404, "File not found")
    return FileResponse(p)


@app.get("/files/mine")
def files_mine(kind: str | None = None, user: dict = Depends(current_user)):
    sql, params = "select * from files where owner_id=%s and uploaded", [user["id"]]
    if kind:
        sql += " and kind=%s"; params.append(kind)
    with pool.connection() as conn:
        return [_file_out(f) for f in conn.execute(sql + " order by created_at desc", params).fetchall()]


@app.get("/files/{fid}/url")
def files_url(fid: uuid.UUID, user: dict = Depends(current_user)):
    with pool.connection() as conn:
        f = conn.execute("select * from files where id=%s and uploaded", (fid,)).fetchone()
        if not f or not _can_read(conn, user, f):
            raise HTTPException(404, "File not found")  # same answer either way: do not reveal what exists
    return {"url": storage.signed_download(f["bucket"], f["path"], 600), "filename": f["filename"]}


@app.patch("/files/{fid}/consent")
def files_consent(fid: uuid.UUID, body: ConsentIn, user: dict = Depends(require_role("educator"))):
    with pool.connection() as conn:
        cur = conn.execute("update files set consent_share=%s where id=%s and owner_id=%s and kind='certificate'",
                           (body.consent_share, fid, user["id"]))
        if cur.rowcount == 0:
            raise HTTPException(404, "File not found")
    return {"ok": True}


@app.delete("/files/{fid}")
def files_delete(fid: uuid.UUID, user: dict = Depends(current_user)):
    with pool.connection() as conn:
        f = conn.execute("select * from files where id=%s and owner_id=%s", (fid, user["id"])).fetchone()
        if not f:
            raise HTTPException(404, "File not found")
        storage.remove(f["bucket"], f["path"])
        conn.execute("delete from files where id=%s", (fid,))
        if f["kind"] == "avatar":
            conn.execute("update users set avatar_url=null where id=%s", (user["id"],))
        if f["kind"] == "intro_video":
            conn.execute("update educator_profiles set intro_video_url=null where user_id=%s", (user["id"],))
    return {"ok": True}


@app.get("/class-requests/{rid}/materials")
def class_materials(rid: uuid.UUID, user: dict = Depends(require_role("student", "educator"))):
    with pool.connection() as conn:
        if not _in_class(conn, rid, user["id"]):
            raise HTTPException(404, "Class not found")
        return conn.execute("""select f.id::text as id, f.filename as title, u.full_name as "from" from files f
                               join users u on u.id = f.owner_id
                               where f.class_request_id=%s and f.kind='material' and f.uploaded order by f.created_at""", (rid,)).fetchall()


@app.get("/admin/certificates")
def admin_certs(_: dict = Depends(require_admin)):
    with pool.connection() as conn:
        return conn.execute("""select f.id::text as id, f.filename, f.review_status, f.consent_share, u.full_name, u.email
                               from files f join users u on u.id = f.owner_id
                               where f.kind='certificate' and f.uploaded
                               order by (f.review_status = 'pending') desc, f.created_at desc limit 100""").fetchall()


@app.patch("/admin/certificates/{fid}")
def admin_review(fid: uuid.UUID, body: ReviewIn, _: dict = Depends(require_admin)):
    with pool.connection() as conn:
        f = conn.execute("update files set review_status=%s where id=%s and kind='certificate' returning owner_id",
                         (body.status, fid)).fetchone()
        if not f:
            raise HTTPException(404, "Certificate not found")
        if body.status == "verified":
            conn.execute("update educator_profiles set verification='verified' where user_id=%s", (f["owner_id"],))
        else:
            conn.execute("update educator_profiles set verification='rejected' where user_id=%s and verification<>'verified'", (f["owner_id"],))
    return {"ok": True}


# ---------- Stage 7: ISL School (Class 8-10 Maths & Science), QR Certificates & Blockchain Escrow ----------
from fastapi.security import HTTPAuthorizationCredentials
from .core import bearer


def _optional_user(creds: HTTPAuthorizationCredentials | None = Depends(bearer)) -> dict | None:
    if not creds:
        return None
    try:
        return current_user(creds)
    except HTTPException:
        return None


class CourseIn(BaseModel):
    grade: int = Field(ge=1, le=10)
    section: str = Field("A", max_length=16)
    subject: str = Field(min_length=2, max_length=80)
    title: str = Field(min_length=3, max_length=160)
    description: str = Field(min_length=5, max_length=2000)
    teacher_id: uuid.UUID | None = None
    is_published: bool = True


class QuizItemIn(BaseModel):
    question: str = Field(min_length=5, max_length=500)
    visual_cue: str | None = Field(None, max_length=500)
    options: list[str] = Field(min_length=2, max_length=6)
    correct_index: int = Field(ge=0, le=5)


class LessonIn(BaseModel):
    course_id: uuid.UUID
    title: str = Field(min_length=3, max_length=160)
    order_index: int = Field(1, ge=1, le=100)
    video_url: str = Field(min_length=1, max_length=500)
    captions_vtt: str = Field(min_length=1, max_length=500)
    visual_summary: str = Field(min_length=5, max_length=2000)
    quizzes: list[QuizItemIn] = []


class QuizSubmitIn(BaseModel):
    answers: list[int] = Field(min_length=1)


class LiveLinkIn(BaseModel):
    live_class_url: str | None = Field(None, max_length=500)


class TeacherApproveIn(BaseModel):
    approved: bool = True


class IssueCertIn(BaseModel):
    student_id: uuid.UUID
    course_id: uuid.UUID


class ReleaseScholarshipIn(BaseModel):
    student_id: uuid.UUID
    course_id: uuid.UUID
    recipient_wallet: str | None = Field(None, max_length=120)
    amount_eth: str = Field("0.1", max_length=20)


class SponsorFundIn(BaseModel):
    amount_eth: str = Field("0.25", max_length=20)


@app.get("/school/courses")
def school_courses(grade: int | None = None, subject: str | None = None, user: dict | None = Depends(_optional_user)):
    where, params = ["c.is_published = true"], []
    if grade is not None and 1 <= grade <= 10:
        where.append("c.grade = %s"); params.append(grade)
    if subject:
        where.append("c.subject ilike %s"); params.append(subject)
    with pool.connection() as conn:
        if user and user["role"] == "student" and not _is_admin(user):
            sp = conn.execute(
                "select admission_status, applying_grade, section from student_profiles where user_id=%s",
                (user["id"],),
            ).fetchone()
            if not sp or sp["admission_status"] != "enrolled":
                return []
            where.append("c.grade = %s and c.section = %s")
            params += [sp["applying_grade"] or 1, sp["section"] or "A"]
        elif user and user["role"] == "educator" and not _is_admin(user):
            where.append("c.teacher_id = %s")
            params.append(user["id"])
        return conn.execute(
            f"""select c.id::text as id, c.grade, c.section, c.subject, c.title, c.description, c.is_demo,
                       u.id::text as teacher_id, u.full_name as teacher_name,
                       e.live_class_url, e.school_approved,
                       (select count(*) from lessons l where l.course_id = c.id and l.status = 'published') as lesson_count
                from courses c
                left join users u on u.id = c.teacher_id
                left join educator_profiles e on e.user_id = c.teacher_id
                where {' and '.join(where)}
                order by c.grade asc, c.section asc, c.subject asc, c.created_at asc""",
            params,
        ).fetchall()


@app.get("/school/courses/{cid}")
def school_course_detail(cid: uuid.UUID, user: dict | None = Depends(_optional_user)):
    with pool.connection() as conn:
        course = conn.execute(
            """select c.id::text as id, c.grade, c.section, c.subject, c.title, c.description, c.is_demo,
                      u.id::text as teacher_id, u.full_name as teacher_name,
                      e.live_class_url, e.school_approved
               from courses c
               left join users u on u.id = c.teacher_id
               left join educator_profiles e on e.user_id = c.teacher_id
               where c.id = %s""",
            (cid,),
        ).fetchone()
        if course and user and not _is_admin(user):
            if user["role"] == "student":
                sp = conn.execute(
                    "select admission_status, applying_grade, section from student_profiles where user_id=%s",
                    (user["id"],),
                ).fetchone()
                if not sp or sp["admission_status"] != "enrolled":
                    raise HTTPException(403, "Classroom access is locked until Admin allocates your class and section")
                if (sp["applying_grade"] or 1) != course["grade"] or (sp["section"] or "A") != (course["section"] or "A"):
                    raise HTTPException(403, "Students can only access their own allocated class section")
            elif user["role"] == "educator" and course["teacher_id"] != user["id"]:
                raise HTTPException(403, "You can only access your assigned class sections")
        if not course:
            raise HTTPException(404, "Course not found")
        lessons = conn.execute(
            """select id::text as id, title, order_index, video_url, captions_vtt, visual_summary
               from lessons where course_id = %s order by order_index asc, created_at asc""",
            (cid,),
        ).fetchall()
        for l in lessons:
            l["quizzes"] = conn.execute(
                "select id::text as id, question, visual_cue, options from quizzes where lesson_id = %s order by id",
                (l["id"],),
            ).fetchall()
            if user and user["role"] == "student":
                l["progress"] = conn.execute(
                    "select video_completed, quiz_score, quiz_passed from student_progress where student_id=%s and lesson_id=%s",
                    (user["id"], l["id"]),
                ).fetchone()
            else:
                l["progress"] = None
        course["lessons"] = lessons
        return course


@app.post("/school/lessons/{lid}/complete")
def complete_lesson_video(lid: uuid.UUID, user: dict = Depends(require_role("student"))):
    with pool.connection() as conn:
        if not conn.execute("select 1 from lessons where id=%s", (lid,)).fetchone():
            raise HTTPException(404, "Lesson not found")
        conn.execute(
            """insert into student_progress (student_id, lesson_id, video_completed, updated_at)
               values (%s,%s,true,now())
               on conflict (student_id, lesson_id) do update set video_completed=true, updated_at=now()""",
            (user["id"], lid),
        )
    return {"ok": True}


@app.post("/school/lessons/{lid}/quiz")
def submit_lesson_quiz(lid: uuid.UUID, body: QuizSubmitIn, user: dict = Depends(require_role("student"))):
    with pool.connection() as conn:
        qs = conn.execute("select correct_index from quizzes where lesson_id=%s order by id", (lid,)).fetchall()
        if not qs:
            raise HTTPException(404, "No quiz found for this lesson")
        if len(body.answers) != len(qs):
            raise HTTPException(422, f"Expected {len(qs)} answer(s)")
        correct = sum(1 for q, ans in zip(qs, body.answers) if q["correct_index"] == ans)
        score = round((correct / len(qs)) * 100)
        passed = score >= 60
        conn.execute(
            """insert into student_progress (student_id, lesson_id, video_completed, quiz_score, quiz_passed, updated_at)
               values (%s,%s,true,%s,%s,now())
               on conflict (student_id, lesson_id)
               do update set quiz_score=excluded.quiz_score, quiz_passed=excluded.quiz_passed, updated_at=now()""",
            (user["id"], lid, score, passed),
        )
    return {"score": score, "passed": passed, "correct": correct, "total": len(qs)}


@app.get("/school/certificates/mine")
def my_certificates(user: dict = Depends(require_role("student"))):
    with pool.connection() as conn:
        certs = conn.execute(
            """select c.id::text as id, c.cert_code, c.cert_hash, c.status, c.issue_tx_hash, c.issued_at,
                      co.id::text as course_id, co.title as course_title, co.grade, co.subject
               from certificates c join courses co on co.id = c.course_id
               where c.student_id = %s order by c.issued_at desc""",
            (user["id"],),
        ).fetchall()
        scholarship = conn.execute(
            "select amount_eth, recipient_wallet, status, tx_hash, released_at from scholarships where student_id=%s",
            (user["id"],),
        ).fetchone()
    return {"certificates": certs, "scholarship": scholarship}


@app.get("/teacher/school")
def teacher_school(user: dict = Depends(require_role("educator"))):
    with pool.connection() as conn:
        ep = conn.execute(
            "select school_approved, onchain_tx_hash, live_class_url from educator_profiles where user_id=%s",
            (user["id"],),
        ).fetchone()
        courses = conn.execute(
            """select c.id::text as id, c.grade, c.subject, c.title,
                      (select count(*) from lessons l where l.course_id = c.id) as lesson_count
               from courses c where c.teacher_id=%s order by c.grade, c.subject""",
            (user["id"],),
        ).fetchall()
        progress = conn.execute(
            """select u.id::text as student_id, u.full_name as student_name, co.title as course_title,
                      l.title as lesson_title, sp.video_completed, sp.quiz_score, sp.quiz_passed, sp.updated_at
               from student_progress sp
               join users u on u.id = sp.student_id
               join lessons l on l.id = sp.lesson_id
               join courses co on co.id = l.course_id
               where co.teacher_id = %s
               order by sp.updated_at desc limit 50""",
            (user["id"],),
        ).fetchall()
    return {"profile": ep, "courses": courses, "student_progress": progress}


@app.put("/teacher/live-link")
def teacher_live_link(body: LiveLinkIn, user: dict = Depends(require_role("educator"))):
    url = (body.live_class_url or "").strip() or None
    if url and not url.startswith(("http://", "https://")):
        raise HTTPException(422, "Live class link must start with http:// or https://")
    with pool.connection() as conn:
        conn.execute("update educator_profiles set live_class_url=%s where user_id=%s", (url, user["id"]))
    return {"ok": True, "live_class_url": url}


@app.post("/school/lessons", status_code=201)
def add_school_lesson(body: LessonIn, user: dict = Depends(current_user)):
    is_admin = _is_admin(user)
    if user["role"] != "educator" and not is_admin:
        raise HTTPException(403, "Only approved teachers or admins can upload lessons")
    with pool.connection() as conn:
        course = conn.execute("select teacher_id::text as tid from courses where id=%s", (body.course_id,)).fetchone()
        if not course:
            raise HTTPException(404, "Course not found")
        if not is_admin:
            ep = conn.execute("select school_approved from educator_profiles where user_id=%s", (user["id"],)).fetchone()
            if not ep or not ep["school_approved"]:
                raise HTTPException(403, "Admin approval is required before uploading school lessons")
            if course["tid"] and course["tid"] != user["id"]:
                raise HTTPException(403, "You can only upload lessons to your assigned courses")
        lesson = conn.execute(
            """insert into lessons (course_id, title, order_index, video_url, captions_vtt, visual_summary)
               values (%s,%s,%s,%s,%s,%s) returning id::text as id""",
            (body.course_id, body.title.strip(), body.order_index, body.video_url.strip(),
             body.captions_vtt.strip(), body.visual_summary.strip()),
        ).fetchone()
        for q in body.quizzes:
            if q.correct_index >= len(q.options):
                raise HTTPException(422, "Quiz correct_index out of range")
            conn.execute(
                "insert into quizzes (lesson_id, question, visual_cue, options, correct_index) values (%s,%s,%s,%s,%s)",
                (lesson["id"], q.question.strip(), q.visual_cue, Jsonb(q.options), q.correct_index),
            )
    return lesson


@app.get("/admin/school-overview")
def admin_school_overview(_: dict = Depends(require_admin)):
    with pool.connection() as conn:
        teachers = conn.execute(
            """select u.id::text as id, u.full_name, u.email, e.subjects, e.school_approved,
                      e.onchain_tx_hash, e.verification::text as verification
               from users u join educator_profiles e on e.user_id = u.id
               order by e.school_approved asc, u.created_at desc limit 50"""
        ).fetchall()
        courses = conn.execute(
            """select c.id::text as id, c.grade, c.subject, c.title, c.is_published,
                      u.id::text as teacher_id, u.full_name as teacher_name
               from courses c left join users u on u.id = c.teacher_id
               order by c.grade, c.subject"""
        ).fetchall()
        completions = conn.execute(
            """select u.id::text as student_id, u.full_name as student_name, u.email,
                      co.id::text as course_id, co.title as course_title, co.grade, co.subject,
                      count(sp.id) filter (where sp.quiz_passed) as lessons_passed,
                      (select count(*) from lessons l where l.course_id = co.id) as total_lessons,
                      cert.id::text as cert_id, cert.cert_code, cert.status as cert_status,
                      sch.tx_hash as scholarship_tx
               from users u
               cross join courses co
               left join lessons l on l.course_id = co.id
               left join student_progress sp on sp.lesson_id = l.id and sp.student_id = u.id
               left join certificates cert on cert.student_id = u.id and cert.course_id = co.id
               left join scholarships sch on sch.student_id = u.id
               where u.role = 'student'
               group by u.id, u.full_name, u.email, co.id, co.title, co.grade, co.subject,
                        cert.id, cert.cert_code, cert.status, sch.tx_hash
               having count(sp.id) > 0 or cert.id is not null
               order by lessons_passed desc limit 100"""
        ).fetchall()
        certs = conn.execute(
            """select c.id::text as id, c.cert_code, c.cert_hash, c.status, c.issue_tx_hash, c.revoke_tx_hash,
                      c.issued_at, u.full_name as student_name, co.title as course_title
               from certificates c join users u on u.id = c.student_id join courses co on co.id = c.course_id
               order by c.issued_at desc limit 100"""
        ).fetchall()
    return {
        "teachers": teachers,
        "courses": courses,
        "completions": completions,
        "certificates": certs,
        "blockchain": chain.health(),
        "escrow": chain.escrow_status(),
    }


@app.post("/admin/teachers/{uid}/approve")
def admin_approve_teacher(uid: uuid.UUID, body: TeacherApproveIn, _: dict = Depends(require_admin)):
    res = chain.approve_teacher(str(uid), body.approved)
    with pool.connection() as conn:
        cur = conn.execute(
            "update educator_profiles set school_approved=%s, onchain_tx_hash=%s where user_id=%s",
            (body.approved, res["txHash"], uid),
        )
        if cur.rowcount == 0:
            raise HTTPException(404, "Teacher not found")
    return {"ok": True, "approved": body.approved, "tx_hash": res["txHash"]}


@app.post("/admin/courses", status_code=201)
def admin_create_course(body: CourseIn, _: dict = Depends(require_admin)):
    with pool.connection() as conn:
        return conn.execute(
            """insert into courses (grade, section, subject, title, description, teacher_id, is_published)
               values (%s,%s,%s,%s,%s,%s,%s) returning id::text as id""",
            (body.grade, body.section.strip() or "A", body.subject.strip(), body.title.strip(), body.description.strip(), body.teacher_id, body.is_published),
        ).fetchone()


@app.post("/admin/certificates/issue", status_code=201)
def admin_issue_certificate(body: IssueCertIn, admin: dict = Depends(require_admin)):
    with pool.connection() as conn:
        stu = conn.execute("select id from users where id=%s and role='student'", (body.student_id,)).fetchone()
        co = conn.execute("select id from courses where id=%s", (body.course_id,)).fetchone()
        if not stu or not co:
            raise HTTPException(404, "Student or course not found")
        if conn.execute("select 1 from certificates where student_id=%s and course_id=%s",
                        (body.student_id, body.course_id)).fetchone():
            raise HTTPException(409, "Certificate already issued for this student and course")
        cert_code = f"ST-{body.course_id.hex[:6].upper()}-{secrets.token_hex(3).upper()}"
        cert_hash = chain.key_hash("cert", f"{cert_code}:{body.student_id}:{body.course_id}")
        res = chain.issue_certificate(cert_hash, str(body.course_id))
        row = conn.execute(
            """insert into certificates (cert_code, cert_hash, student_id, course_id, issued_by, issue_tx_hash)
               values (%s,%s,%s,%s,%s,%s) returning id::text as id, cert_code, cert_hash, issue_tx_hash""",
            (cert_code, cert_hash, body.student_id, body.course_id, admin["id"], res["txHash"]),
        ).fetchone()
    return row


@app.post("/admin/certificates/{cid}/revoke")
def admin_revoke_certificate(cid: uuid.UUID, _: dict = Depends(require_admin)):
    with pool.connection() as conn:
        cert = conn.execute("select cert_hash, status from certificates where id=%s", (cid,)).fetchone()
        if not cert:
            raise HTTPException(404, "Certificate not found")
        if cert["status"] == "revoked":
            raise HTTPException(409, "Certificate is already revoked")
        res = chain.revoke_certificate(cert["cert_hash"])
        conn.execute(
            "update certificates set status='revoked', revoke_tx_hash=%s where id=%s",
            (res["txHash"], cid),
        )
    return {"ok": True, "tx_hash": res["txHash"]}


@app.post("/admin/scholarships/release", status_code=201)
def admin_release_scholarship(body: ReleaseScholarshipIn, _: dict = Depends(require_admin)):
    with pool.connection() as conn:
        if conn.execute("select 1 from scholarships where student_id=%s", (body.student_id,)).fetchone():
            raise HTTPException(409, "Scholarship already released for this student")
        res = chain.release_scholarship(str(body.student_id), body.recipient_wallet, body.amount_eth)
        row = conn.execute(
            """insert into scholarships (student_id, course_id, amount_eth, recipient_wallet, tx_hash)
               values (%s,%s,%s,%s,%s) returning id::text as id, tx_hash, recipient_wallet, amount_eth""",
            (body.student_id, body.course_id, res["amountEth"], res["recipient"], res["txHash"]),
        ).fetchone()
    return row


@app.get("/public/verify/{cert_code}")
def public_verify_certificate(cert_code: str):
    with pool.connection() as conn:
        row = conn.execute(
            """select c.cert_code, c.cert_hash, c.status, c.issue_tx_hash, c.revoke_tx_hash, c.issued_at,
                      co.title as course_title, co.grade, co.subject, u.full_name as student_name
               from certificates c
               join courses co on co.id = c.course_id
               join users u on u.id = c.student_id
               where upper(c.cert_code) = upper(%s)""",
            (cert_code.strip(),),
        ).fetchone()
    if not row:
        raise HTTPException(404, "Certificate not found")
    onchain = chain.verify_certificate(row["cert_hash"])
    return {**row, "onchain": onchain}


@app.get("/public/sponsor")
def public_sponsor_info():
    with pool.connection() as conn:
        cnt = conn.execute("select count(*) as n from scholarships").fetchone()
    return {"escrow": chain.escrow_status(), "scholarships_released": cnt["n"] if cnt else 0}


@app.post("/public/sponsor/fund", dependencies=[Depends(limit("sponsor_fund", 15, 300))])
def public_sponsor_fund(body: SponsorFundIn):
    return chain.fund_pool(body.amount_eth)


from .school_routes import router as school_router  # noqa: E402
from .admissions_routes import router as admissions_router  # noqa: E402
from .sections_routes import router as sections_router  # noqa: E402
app.include_router(school_router)
app.include_router(admissions_router)
app.include_router(sections_router)

from pathlib import Path as _Path  # noqa: E402

_DIST_DIR = _Path(os.getenv("FRONTEND_DIST_DIR") or (_Path(__file__).resolve().parent.parent.parent / "frontend" / "dist")).resolve()


@app.get("/{full_path:path}", include_in_schema=False)
def _serve_spa(full_path: str, request: Request):
    index_file = _DIST_DIR / "index.html"
    if not index_file.is_file():
        raise HTTPException(404, "Not found")
    clean = full_path.lstrip("/")
    if clean:
        candidate = (_DIST_DIR / clean).resolve()
        if (_DIST_DIR == candidate.parent or _DIST_DIR in candidate.parents) and candidate.is_file():
            return FileResponse(candidate)
    accept = request.headers.get("accept", "")
    if "text/html" in accept and not clean.startswith(("files/", "ws/", "api/")):
        return FileResponse(index_file)
    raise HTTPException(404, "Not found")
