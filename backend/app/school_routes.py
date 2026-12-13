import datetime as _dt
import secrets
import uuid
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from psycopg.types.json import Jsonb
from pydantic import BaseModel, Field

from . import chain
from .core import current_user, pool, require_role

router = APIRouter()

ADMISSION_STATUSES = (
    "draft",
    "submitted",
    "under_review",
    "documents_required",
    "approved",
    "rejected",
    "enrolled",
)
RECRUITMENT_STATUSES = (
    "submitted",
    "under_review",
    "interview_scheduled",
    "selected",
    "rejected",
    "appointed",
    "active",
    "inactive",
)
DAYS = ("Mon", "Tue", "Wed", "Thu", "Fri", "Sat")


def _is_admin_user(user: dict) -> bool:
    from .main import _is_admin
    return _is_admin(user)


def _require_admin(user: dict = Depends(current_user)) -> dict:
    if not _is_admin_user(user):
        raise HTTPException(403, "Admins only")
    return user


def _require_enrolled_student(conn, uid: str) -> dict:
    sp = conn.execute("select * from student_profiles where user_id=%s", (uid,)).fetchone()
    if not sp or sp["admission_status"] != "enrolled":
        raise HTTPException(403, "Academic access is unlocked after admission approval and enrollment.")
    return sp


def _require_appointed_educator(conn, uid: str) -> dict:
    ep = conn.execute("select * from educator_profiles where user_id=%s", (uid,)).fetchone()
    if not ep or (ep["recruitment_status"] not in ("appointed", "active") and not ep["school_approved"]):
        raise HTTPException(403, "Teaching access requires Admin appointment.")
    return ep


def _letter_grade(pct: float) -> str:
    if pct >= 90:
        return "A+"
    if pct >= 80:
        return "A"
    if pct >= 70:
        return "B+"
    if pct >= 60:
        return "B"
    if pct >= 50:
        return "C"
    return "Needs Support"


# ---------- Models ----------
class AdmissionUpdateIn(BaseModel):
    full_name: str | None = Field(None, min_length=2, max_length=120)
    phone: str | None = Field(None, max_length=40)
    dob: _dt.date | None = None
    address: str | None = Field(None, max_length=500)
    previous_school: str | None = Field(None, max_length=200)
    previous_education: str | None = Field(None, max_length=200)
    applying_grade: int = Field(ge=1, le=10)
    parent_name: str | None = Field(None, max_length=120)
    parent_contact: str | None = Field(None, max_length=160)
    parent_consent: bool = False
    preferred_sign_language: str | None = Field(None, max_length=120)
    accessibility_prefs: str | None = Field(None, max_length=500)
    submit: bool = True


class StudentPrefsIn(BaseModel):
    full_name: str | None = Field(None, min_length=2, max_length=120)
    phone: str | None = Field(None, max_length=40)
    address: str | None = Field(None, max_length=500)
    parent_name: str | None = Field(None, max_length=120)
    parent_contact: str | None = Field(None, max_length=160)
    preferred_sign_language: str | None = Field(None, max_length=120)
    accessibility_prefs: str | None = Field(None, max_length=500)
    notification_prefs: dict | None = None


class AssignmentSubmitIn(BaseModel):
    answer_text: str | None = Field(None, max_length=5000)
    file_url: str | None = Field(None, max_length=500)


class ExamSubmitIn(BaseModel):
    answers: list = Field(default_factory=list)


class MessageIn(BaseModel):
    recipient_id: uuid.UUID | None = None
    course_id: uuid.UUID | None = None
    body: str = Field(min_length=1, max_length=2000)


class LessonManageIn(BaseModel):
    course_id: uuid.UUID
    chapter: str = Field("Chapter 1", min_length=1, max_length=120)
    title: str = Field(min_length=3, max_length=160)
    description: str | None = Field(None, max_length=2000)
    order_index: int = Field(1, ge=1, le=100)
    video_url: str = Field("/sample-videos/isl-math.webm", min_length=1, max_length=500)
    captions_vtt: str = Field("/sample-videos/isl-math.vtt", min_length=1, max_length=500)
    notes_url: str | None = Field(None, max_length=500)
    slides_url: str | None = Field(None, max_length=500)
    image_url: str | None = Field(None, max_length=500)
    visual_summary: str = Field(min_length=5, max_length=2000)
    status: Literal["draft", "published"] = "published"
    quiz_question: str | None = None
    quiz_cue: str | None = None
    quiz_options: list[str] = []
    quiz_correct_index: int = 0


class AssignmentCreateIn(BaseModel):
    course_id: uuid.UUID
    title: str = Field(min_length=3, max_length=160)
    instructions: str = Field(min_length=5, max_length=3000)
    attachment_url: str | None = Field(None, max_length=500)
    deadline: _dt.datetime | None = None
    max_marks: int = Field(20, ge=1, le=500)


class SubmissionEvalIn(BaseModel):
    marks: int = Field(ge=0, le=500)
    feedback: str = Field(min_length=1, max_length=1000)


class ExamQuestionIn(BaseModel):
    q_type: Literal["mcq", "text", "image"] = "mcq"
    prompt: str = Field(min_length=3, max_length=1000)
    image_url: str | None = Field(None, max_length=500)
    options: list[str] = []
    correct_index: int | None = None
    max_marks: int = Field(5, ge=1, le=100)


class ExamCreateIn(BaseModel):
    course_id: uuid.UUID
    title: str = Field(min_length=3, max_length=160)
    instructions: str | None = Field(None, max_length=2000)
    duration_minutes: int = Field(30, ge=5, le=180)
    scheduled_at: _dt.datetime | None = None
    questions: list[ExamQuestionIn] = Field(min_length=1)


class ExamEvalIn(BaseModel):
    total_marks: int = Field(ge=0, le=1000)
    teacher_remarks: str = Field(min_length=1, max_length=1000)


class AttendanceMarkIn(BaseModel):
    course_id: uuid.UUID
    student_id: uuid.UUID
    session_date: _dt.date
    status: Literal["present", "absent", "late"]


class RemarkIn(BaseModel):
    student_id: uuid.UUID
    course_id: uuid.UUID
    remark: str = Field(min_length=2, max_length=1000)


class AnnouncementIn(BaseModel):
    course_id: uuid.UUID | None = None
    title: str = Field(min_length=3, max_length=160)
    body: str = Field(min_length=3, max_length=3000)
    target_role: Literal["all", "student", "educator"] = "all"


class AdminAdmissionIn(BaseModel):
    admission_status: Literal["draft", "submitted", "under_review", "documents_required", "approved", "rejected", "enrolled"]
    applying_grade: int | None = Field(None, ge=1, le=10)
    section: str | None = Field(None, max_length=10)
    admission_notes: str | None = Field(None, max_length=1000)


class AdminRecruitmentIn(BaseModel):
    recruitment_status: Literal["submitted", "under_review", "interview_scheduled", "selected", "rejected", "appointed", "active", "inactive"]
    recruitment_notes: str | None = Field(None, max_length=1000)


class AdminCourseIn(BaseModel):
    grade: int = Field(ge=1, le=10)
    section: str = Field("A", max_length=10)
    subject: str = Field(min_length=2, max_length=80)
    title: str = Field(min_length=4, max_length=160)
    description: str = Field(min_length=5, max_length=2000)
    teacher_id: uuid.UUID | None = None
    is_published: bool = True


class TimetableSlotIn(BaseModel):
    course_id: uuid.UUID
    day_of_week: Literal["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
    start_time: str = Field(min_length=3, max_length=30)
    end_time: str = Field(min_length=3, max_length=30)
    room_label: str = Field("Live ISL Room", max_length=80)


# ---------- STUDENT PORTAL ENDPOINTS ----------
@router.put("/student/admission")
def save_student_admission(body: AdmissionUpdateIn, user: dict = Depends(require_role("student"))):
    uid = user["id"]
    with pool.connection() as conn:
        sp = conn.execute("select application_id, admission_status from student_profiles where user_id=%s", (uid,)).fetchone()
        app_id = (sp and sp["application_id"]) or f"ADM-2026-{secrets.token_hex(2).upper()}"
        current_status = sp["admission_status"] if sp else "draft"
        next_status = current_status if current_status == "enrolled" else ("submitted" if body.submit else "draft")
        if body.full_name:
            conn.execute("update users set full_name=%s, phone=%s where id=%s", (body.full_name.strip(), body.phone, uid))
        elif body.phone is not None:
            conn.execute("update users set phone=%s where id=%s", (body.phone.strip() or None, uid))
        conn.execute(
            """update student_profiles
               set application_id=%s, dob=%s, address=%s, previous_school=%s, previous_education=%s,
                   applying_grade=%s, parent_name=%s, parent_contact=%s, parent_consent=%s,
                   preferred_sign_language=%s, accessibility_prefs=%s, admission_status=%s
               where user_id=%s""",
            (
                app_id, body.dob, body.address, body.previous_school, body.previous_education,
                body.applying_grade, body.parent_name, body.parent_contact, body.parent_consent,
                body.preferred_sign_language, body.accessibility_prefs, next_status, uid,
            ),
        )
    return {"ok": True, "application_id": app_id, "admission_status": next_status}


@router.put("/student/profile")
def update_student_profile(body: StudentPrefsIn, user: dict = Depends(require_role("student"))):
    uid = user["id"]
    with pool.connection() as conn:
        if body.full_name is not None:
            conn.execute("update users set full_name=%s where id=%s", (body.full_name.strip(), uid))
        if body.phone is not None:
            conn.execute("update users set phone=%s where id=%s", (body.phone.strip() or None, uid))
        conn.execute(
            """update student_profiles
               set address=coalesce(%s, address),
                   parent_name=coalesce(%s, parent_name),
                   parent_contact=coalesce(%s, parent_contact),
                   preferred_sign_language=coalesce(%s, preferred_sign_language),
                   accessibility_prefs=coalesce(%s, accessibility_prefs),
                   notification_prefs=coalesce(%s, notification_prefs)
               where user_id=%s""",
            (
                body.address, body.parent_name, body.parent_contact,
                body.preferred_sign_language, body.accessibility_prefs,
                Jsonb(body.notification_prefs) if body.notification_prefs is not None else None,
                uid,
            ),
        )
    return {"ok": True}


@router.get("/student/portal")
def student_portal(user: dict = Depends(require_role("student"))):
    uid = user["id"]
    with pool.connection() as conn:
        sp = conn.execute(
            """select u.id::text as id, u.full_name, u.email, u.phone, u.location, u.avatar_url,
                      sp.application_id, sp.dob, sp.age, sp.parent_consent, sp.parent_name, sp.parent_contact,
                      sp.address, sp.previous_school, sp.previous_education, sp.applying_grade, sp.section,
                      sp.preferred_sign_language, sp.accessibility_prefs, sp.learning_interests,
                      sp.admission_status, sp.admission_notes, sp.notification_prefs
               from users u join student_profiles sp on sp.user_id = u.id
               where u.id = %s""",
            (uid,),
        ).fetchone()
        docs = conn.execute(
            "select id::text as id, filename, kind, created_at from files where owner_id=%s and kind='admission_doc' and uploaded order by created_at desc",
            (uid,),
        ).fetchall()
        announcements = conn.execute(
            """select a.id::text as id, a.title, a.body, a.course_id::text as course_id, a.created_at,
                      u.full_name as author_name, c.title as course_title
               from announcements a
               left join users u on u.id = a.author_id
               left join courses c on c.id = a.course_id
               where a.target_role in ('all','student')
               order by a.created_at desc limit 20"""
        ).fetchall()

        if not sp or sp["admission_status"] != "enrolled":
            return {
                "enrolled": False,
                "profile": sp,
                "documents": docs,
                "announcements": announcements,
                "notifications": [
                    {"kind": "admission", "text": f"Enrollment Status: {(sp.get('admission_status') or 'pending_allocation').replace('_', ' ').title()}."}
                ],
            }

        grade = sp["applying_grade"] or 8
        section = sp["section"] or "A"
        sec_info = conn.execute(
            """select ss.max_capacity, u.id::text as teacher_id, u.full_name as teacher_name, u.email as teacher_email
               from school_sections ss left join users u on u.id = ss.teacher_id
               where ss.grade = %s and ss.section = %s""",
            (grade, section),
        ).fetchone()
        if sec_info:
            sp["section_teacher"] = sec_info.get("teacher_name")
            sp["section_teacher_email"] = sec_info.get("teacher_email")
            sp["section_capacity"] = sec_info.get("max_capacity") or 15
        courses = conn.execute(
            """select c.id::text as id, c.grade, c.section, c.subject, c.title, c.description,
                      u.id::text as teacher_id, u.full_name as teacher_name, e.live_class_url
               from courses c
               left join users u on u.id = c.teacher_id
               left join educator_profiles e on e.user_id = c.teacher_id
               where c.is_published = true and c.grade = %s and c.section = %s
               order by c.subject asc""",
            (grade, section),
        ).fetchall()
        cids = [c["id"] for c in courses]

        timetable = []
        lessons = []
        assignments = []
        exams = []
        attendance_rows = []
        remarks = []
        if cids:
            timetable = conn.execute(
                """select ts.id::text as id, ts.course_id::text as course_id, ts.day_of_week,
                          ts.start_time, ts.end_time, ts.room_label, c.subject, c.title as course_title,
                          u.full_name as teacher_name
                   from timetable_slots ts
                   join courses c on c.id = ts.course_id
                   left join users u on u.id = c.teacher_id
                   where ts.course_id::text = any(%s)
                   order by ts.day_of_week, ts.start_time""",
                (cids,),
            ).fetchall()

            lessons = conn.execute(
                """select l.id::text as id, l.course_id::text as course_id, l.chapter, l.title, l.description,
                          l.order_index, l.video_url, l.captions_vtt, l.notes_url, l.slides_url, l.image_url,
                          l.visual_summary, sp.video_completed, sp.quiz_score, sp.quiz_passed, sp.teacher_feedback
                   from lessons l
                   left join student_progress sp on sp.lesson_id = l.id and sp.student_id = %s
                   where l.course_id::text = any(%s) and l.status = 'published'
                   order by l.order_index asc, l.created_at asc""",
                (uid, cids),
            ).fetchall()
            lids = [l["id"] for l in lessons]
            q_by_lesson = {}
            if lids:
                for q in conn.execute(
                    "select id::text as id, lesson_id::text as lesson_id, question, visual_cue, options from quizzes where lesson_id::text = any(%s) order by id",
                    (lids,),
                ).fetchall():
                    q_by_lesson.setdefault(q["lesson_id"], []).append(q)
            for l in lessons:
                l["quizzes"] = q_by_lesson.get(l["id"], [])

            assignments = conn.execute(
                """select a.id::text as id, a.course_id::text as course_id, a.title, a.instructions,
                          a.attachment_url, a.deadline, a.max_marks, c.subject, c.title as course_title,
                          sub.id::text as submission_id, sub.answer_text, sub.file_url, sub.status as sub_status,
                          sub.marks, sub.feedback, sub.submitted_at
                   from assignments a
                   join courses c on c.id = a.course_id
                   left join assignment_submissions sub on sub.assignment_id = a.id and sub.student_id = %s
                   where a.course_id::text = any(%s)
                   order by a.created_at desc""",
                (uid, cids),
            ).fetchall()

            exams = conn.execute(
                """select ex.id::text as id, ex.course_id::text as course_id, ex.title, ex.instructions,
                          ex.duration_minutes, ex.scheduled_at, ex.results_published, c.subject, c.title as course_title,
                          es.id::text as submission_id, es.total_marks, es.max_marks, es.status as sub_status,
                          es.teacher_remarks, es.submitted_at
                   from exams ex
                   join courses c on c.id = ex.course_id
                   left join exam_submissions es on es.exam_id = ex.id and es.student_id = %s
                   where ex.course_id::text = any(%s)
                   order by ex.scheduled_at asc nulls last""",
                (uid, cids),
            ).fetchall()
            eids = [ex["id"] for ex in exams]
            q_by_exam = {}
            if eids:
                for eq in conn.execute(
                    "select id::text as id, exam_id::text as exam_id, q_type, prompt, image_url, options, max_marks from exam_questions where exam_id::text = any(%s) order by id",
                    (eids,),
                ).fetchall():
                    q_by_exam.setdefault(eq["exam_id"], []).append(eq)
            for ex in exams:
                ex["questions"] = q_by_exam.get(ex["id"], [])
                if not ex["results_published"]:
                    ex["total_marks"] = None

            attendance_rows = conn.execute(
                """select att.id::text as id, att.course_id::text as course_id, att.session_date, att.status,
                          c.subject, c.title as course_title
                   from attendance att join courses c on c.id = att.course_id
                   where att.student_id = %s and att.course_id::text = any(%s)
                   order by att.session_date desc""",
                (uid, cids),
            ).fetchall()

            remarks = conn.execute(
                """select r.remark, r.created_at, c.subject, u.full_name as teacher_name
                   from student_remarks r
                   join courses c on c.id = r.course_id
                   left join users u on u.id = r.teacher_id
                   where r.student_id = %s
                   order by r.created_at desc""",
                (uid,),
            ).fetchall()

        certs = conn.execute(
            """select c.id::text as id, c.cert_code, c.cert_hash, c.status, c.issued_at, co.title as course_title, co.grade, co.subject
               from certificates c join courses co on co.id = c.course_id
               where c.student_id=%s order by c.issued_at desc""",
            (uid,),
        ).fetchall()

        messages = conn.execute(
            """select m.id::text as id, m.body, m.created_at, su.full_name as sender_name, su.role::text as sender_role,
                      ru.full_name as recipient_name
               from school_messages m
               join users su on su.id = m.sender_id
               left join users ru on ru.id = m.recipient_id
               where m.sender_id = %s or m.recipient_id = %s or (m.course_id::text = any(%s) and m.recipient_id is null)
               order by m.created_at desc limit 30""",
            (uid, uid, cids or [""]),
        ).fetchall()

        educators = conn.execute(
            """select distinct u.id::text as id, u.full_name, u.email
               from courses c join users u on u.id = c.teacher_id
               where c.id::text = any(%s)""",
            (cids or [""],),
        ).fetchall()

    # Attendance summary
    total_att = len(attendance_rows)
    present_att = sum(1 for a in attendance_rows if a["status"] in ("present", "late"))
    att_pct = round((present_att / total_att) * 100) if total_att else 100

    # Today's timetable
    today_code = _dt.datetime.now().strftime("%a")[:3]
    todays_classes = [t for t in timetable if t["day_of_week"] == today_code]

    # Report card aggregation by course/subject
    report_subjects = []
    for c in courses:
        c_assigns = [a for a in assignments if a["course_id"] == c["id"] and a["marks"] is not None]
        c_exams = [ex for ex in exams if ex["course_id"] == c["id"] and ex["results_published"] and ex["total_marks"] is not None]
        a_got = sum(a["marks"] for a in c_assigns)
        a_max = sum(a["max_marks"] for a in c_assigns)
        e_got = sum(ex["total_marks"] for ex in c_exams)
        e_max = sum(ex["max_marks"] for ex in c_exams)
        tot_max = a_max + e_max
        pct = round(((a_got + e_got) / tot_max) * 100) if tot_max else None
        c_remarks = [r["remark"] for r in remarks if r["subject"] == c["subject"]]
        report_subjects.append({
            "subject": c["subject"],
            "course_title": c["title"],
            "assignment_marks": f"{a_got}/{a_max}" if a_max else "–",
            "exam_marks": f"{e_got}/{e_max}" if e_max else "–",
            "percentage": pct,
            "grade": _letter_grade(pct) if pct is not None else "Pending",
            "remark": c_remarks[0] if c_remarks else "Participating well in class.",
        })

    pending_assignments = [a for a in assignments if not a["submission_id"]]
    completed_lessons = sum(1 for l in lessons if l["video_completed"] or l["quiz_passed"])
    learning_pct = round((completed_lessons / len(lessons)) * 100) if lessons else 0

    notifications = []
    for a in pending_assignments[:3]:
        notifications.append({"kind": "assignment", "text": f"Pending assignment: {a['title']} ({a['subject']})."})
    for a in attendance_rows[:3]:
        if a["status"] == "absent":
            notifications.append({"kind": "attendance", "text": f"Marked absent on {a['session_date']} for {a['subject']}."})
    for ann in announcements[:3]:
        notifications.append({"kind": "announcement", "text": f"{ann['title']}: {ann['body']}"})

    return {
        "enrolled": True,
        "profile": sp,
        "documents": docs,
        "stats": {
            "total_subjects": len(courses),
            "pending_assignments": len(pending_assignments),
            "attendance_pct": att_pct,
            "learning_progress": learning_pct,
        },
        "courses": courses,
        "timetable": timetable,
        "todays_classes": todays_classes,
        "lessons": lessons,
        "assignments": assignments,
        "exams": exams,
        "attendance": attendance_rows,
        "report_card": report_subjects,
        "remarks": remarks,
        "certificates": certs,
        "announcements": announcements,
        "messages": messages,
        "educators": educators,
        "notifications": notifications,
    }


@router.post("/student/assignments/{aid}/submit")
def submit_assignment(aid: uuid.UUID, body: AssignmentSubmitIn, user: dict = Depends(require_role("student"))):
    if not (body.answer_text and body.answer_text.strip()) and not body.file_url:
        raise HTTPException(422, "Provide a written answer or attach a file.")
    with pool.connection() as conn:
        _require_enrolled_student(conn, user["id"])
        if not conn.execute("select 1 from assignments where id=%s", (aid,)).fetchone():
            raise HTTPException(404, "Assignment not found")
        conn.execute(
            """insert into assignment_submissions (assignment_id, student_id, answer_text, file_url, status, submitted_at)
               values (%s,%s,%s,%s,'submitted',now())
               on conflict (assignment_id, student_id)
               do update set answer_text=excluded.answer_text, file_url=excluded.file_url, status='submitted', submitted_at=now()""",
            (aid, user["id"], body.answer_text, body.file_url),
        )
    return {"ok": True}


@router.post("/student/exams/{eid}/submit")
def submit_exam(eid: uuid.UUID, body: ExamSubmitIn, user: dict = Depends(require_role("student"))):
    with pool.connection() as conn:
        _require_enrolled_student(conn, user["id"])
        qs = conn.execute(
            "select id::text as id, q_type, correct_index, max_marks from exam_questions where exam_id=%s order by id",
            (eid,),
        ).fetchall()
        if not qs:
            raise HTTPException(404, "Examination not found")
        if len(body.answers) != len(qs):
            raise HTTPException(422, f"Expected {len(qs)} answer(s)")
        total_max = sum(q["max_marks"] for q in qs)
        auto_score = 0
        has_subjective = False
        for q, ans in zip(qs, body.answers):
            if q["q_type"] == "mcq":
                if q["correct_index"] is not None and ans == q["correct_index"]:
                    auto_score += q["max_marks"]
            else:
                has_subjective = True
        status = "submitted" if has_subjective else "evaluated"
        conn.execute(
            """insert into exam_submissions (exam_id, student_id, answers, total_marks, max_marks, status, submitted_at)
               values (%s,%s,%s,%s,%s,%s,now())
               on conflict (exam_id, student_id)
               do update set answers=excluded.answers, total_marks=excluded.total_marks,
                             max_marks=excluded.max_marks, status=excluded.status, submitted_at=now()""",
            (eid, user["id"], Jsonb(body.answers), auto_score, total_max, status),
        )
    return {"ok": True, "auto_marks": auto_score, "max_marks": total_max, "status": status}


@router.post("/school/messages", status_code=201)
def send_school_message(body: MessageIn, user: dict = Depends(current_user)):
    with pool.connection() as conn:
        return conn.execute(
            """insert into school_messages (sender_id, recipient_id, course_id, body)
               values (%s,%s,%s,%s) returning id::text as id""",
            (user["id"], body.recipient_id, body.course_id, body.body.strip()),
        ).fetchone()


# ---------- EDUCATOR PORTAL ENDPOINTS ----------
@router.get("/teacher/portal-full")
def teacher_portal_full(user: dict = Depends(require_role("educator"))):
    uid = user["id"]
    with pool.connection() as conn:
        ep = conn.execute(
            """select u.id::text as id, u.full_name, u.email, u.phone, u.location, u.avatar_url,
                      e.dob, e.headline, e.bio, e.qualifications, e.experience_years, e.subjects,
                      e.sign_language, e.isl_level, e.spoken_languages, e.previous_experience,
                      e.intro_video_url, e.live_class_url, e.school_approved,
                      e.recruitment_status, e.recruitment_notes, e.verification::text as verification,
                      e.availability, e.time_slots
               from users u join educator_profiles e on e.user_id = u.id
               where u.id = %s""",
            (uid,),
        ).fetchone()
        is_appointed = bool(ep and (ep["recruitment_status"] in ("appointed", "active") or ep["school_approved"]))
        sec_rows = conn.execute(
            """select ss.id::text as id, ss.grade, ss.section, ss.max_capacity
               from school_sections ss where ss.teacher_id = %s
               order by ss.grade asc, ss.section asc""",
            (uid,),
        ).fetchall()
        courses = conn.execute(
            """select c.id::text as id, c.grade, c.section, c.subject, c.title, c.description,
                      (select count(*) from lessons l where l.course_id = c.id and l.status='published') as published_lessons
               from courses c
               where c.teacher_id = %s
                  or exists (select 1 from school_sections ss where ss.teacher_id = %s and ss.grade = c.grade and ss.section = c.section)
               order by c.grade, c.section, c.subject""",
            (uid, uid),
        ).fetchall()
        cids = [c["id"] for c in courses]

        students = []
        lessons = []
        assignments = []
        assignment_submissions = []
        exams = []
        exam_submissions = []
        timetable = []
        attendance = []
        announcements = conn.execute(
            """select a.id::text as id, a.title, a.body, a.course_id::text as course_id, a.created_at, c.title as course_title
               from announcements a left join courses c on c.id = a.course_id
               where a.author_id = %s or a.course_id::text = any(%s) or a.target_role in ('all','educator')
               order by a.created_at desc limit 20""",
            (uid, cids or [""]),
        ).fetchall()

        if cids:
            students = conn.execute(
                """select distinct u.id::text as id, u.full_name, u.email, u.phone, u.avatar_url,
                          sp.applying_grade as grade, sp.section, sp.preferred_sign_language,
                          sp.parent_name, sp.parent_contact,
                          (select round(avg(case when att.status in ('present','late') then 100.0 else 0.0 end))
                             from attendance att where att.student_id = u.id and att.course_id::text = any(%s)) as attendance_pct
                   from users u
                   join student_profiles sp on sp.user_id = u.id
                   join courses c on c.grade = sp.applying_grade and c.section = sp.section
                   where sp.admission_status = 'enrolled' and c.id::text = any(%s)
                   order by sp.applying_grade, u.full_name""",
                (cids, cids),
            ).fetchall()

            lessons = conn.execute(
                """select l.id::text as id, l.course_id::text as course_id, l.chapter, l.title, l.description,
                          l.order_index, l.video_url, l.captions_vtt, l.notes_url, l.slides_url, l.image_url,
                          l.visual_summary, l.status, c.grade, c.subject, c.title as course_title
                   from lessons l join courses c on c.id = l.course_id
                   where l.course_id::text = any(%s)
                   order by c.grade, l.order_index, l.created_at desc""",
                (cids,),
            ).fetchall()

            assignments = conn.execute(
                """select a.id::text as id, a.course_id::text as course_id, a.title, a.instructions,
                          a.attachment_url, a.deadline, a.max_marks, c.grade, c.subject, c.title as course_title
                   from assignments a join courses c on c.id = a.course_id
                   where a.course_id::text = any(%s) order by a.created_at desc""",
                (cids,),
            ).fetchall()

            assignment_submissions = conn.execute(
                """select sub.id::text as id, sub.assignment_id::text as assignment_id, sub.student_id::text as student_id,
                          sub.answer_text, sub.file_url, sub.status, sub.marks, sub.feedback, sub.submitted_at,
                          u.full_name as student_name, a.title as assignment_title, a.max_marks, c.subject, c.grade
                   from assignment_submissions sub
                   join assignments a on a.id = sub.assignment_id
                   join courses c on c.id = a.course_id
                   join users u on u.id = sub.student_id
                   where a.course_id::text = any(%s)
                   order by (sub.status = 'submitted') desc, sub.submitted_at desc""",
                (cids,),
            ).fetchall()

            exams = conn.execute(
                """select ex.id::text as id, ex.course_id::text as course_id, ex.title, ex.instructions,
                          ex.duration_minutes, ex.scheduled_at, ex.results_published, c.grade, c.subject, c.title as course_title
                   from exams ex join courses c on c.id = ex.course_id
                   where ex.course_id::text = any(%s) order by ex.created_at desc""",
                (cids,),
            ).fetchall()

            exam_submissions = conn.execute(
                """select es.id::text as id, es.exam_id::text as exam_id, es.student_id::text as student_id,
                          es.answers, es.total_marks, es.max_marks, es.status, es.teacher_remarks, es.submitted_at,
                          u.full_name as student_name, ex.title as exam_title, c.subject, c.grade
                   from exam_submissions es
                   join exams ex on ex.id = es.exam_id
                   join courses c on c.id = ex.course_id
                   join users u on u.id = es.student_id
                   where ex.course_id::text = any(%s)
                   order by (es.status = 'submitted') desc, es.submitted_at desc""",
                (cids,),
            ).fetchall()

            timetable = conn.execute(
                """select ts.id::text as id, ts.course_id::text as course_id, ts.day_of_week, ts.start_time, ts.end_time,
                          ts.room_label, c.grade, c.section, c.subject, c.title as course_title
                   from timetable_slots ts join courses c on c.id = ts.course_id
                   where ts.course_id::text = any(%s) order by ts.day_of_week, ts.start_time""",
                (cids,),
            ).fetchall()

            attendance = conn.execute(
                """select att.id::text as id, att.course_id::text as course_id, att.student_id::text as student_id,
                          att.session_date, att.status, u.full_name as student_name, c.subject, c.grade
                   from attendance att join users u on u.id = att.student_id join courses c on c.id = att.course_id
                   where att.course_id::text = any(%s) order by att.session_date desc limit 50""",
                (cids,),
            ).fetchall()

        messages = conn.execute(
            """select m.id::text as id, m.body, m.created_at, su.full_name as sender_name, su.role::text as sender_role,
                      ru.full_name as recipient_name
               from school_messages m
               join users su on su.id = m.sender_id
               left join users ru on ru.id = m.recipient_id
               where m.sender_id = %s or m.recipient_id = %s or m.course_id::text = any(%s)
               order by m.created_at desc limit 30""",
            (uid, uid, cids or [""]),
        ).fetchall()

        assigned_sections = []
        for s in sec_rows:
            sec_studs = [st for st in students if st["grade"] == s["grade"] and st["section"] == s["section"]]
            sec_courses = [c for c in courses if c["grade"] == s["grade"] and c["section"] == s["section"]]
            cap = s["max_capacity"] or 15
            assigned_sections.append({
                "id": s["id"],
                "grade": s["grade"],
                "section": s["section"],
                "max_capacity": cap,
                "enrolled_count": len(sec_studs),
                "available_seats": max(0, cap - len(sec_studs)),
                "students": sec_studs,
                "courses": sec_courses,
            })

    return {
        "profile": ep,
        "is_appointed": is_appointed,
        "assigned_sections": assigned_sections,
        "courses": courses,
        "students": students,
        "lessons": lessons,
        "assignments": assignments,
        "assignment_submissions": assignment_submissions,
        "exams": exams,
        "exam_submissions": exam_submissions,
        "timetable": timetable,
        "attendance": attendance,
        "announcements": announcements,
        "messages": messages,
    }


@router.post("/teacher/lessons", status_code=201)
def teacher_create_lesson(body: LessonManageIn, user: dict = Depends(require_role("educator"))):
    with pool.connection() as conn:
        _require_appointed_educator(conn, user["id"])
        if not conn.execute("select 1 from courses where id=%s and teacher_id=%s", (body.course_id, user["id"])).fetchone():
            raise HTTPException(403, "You can only manage lessons for your assigned classes")
        lesson = conn.execute(
            """insert into lessons (course_id, chapter, title, description, order_index, video_url, captions_vtt,
                                    notes_url, slides_url, image_url, visual_summary, status)
               values (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) returning id::text as id""",
            (body.course_id, body.chapter, body.title.strip(), body.description, body.order_index,
             body.video_url, body.captions_vtt, body.notes_url, body.slides_url, body.image_url,
             body.visual_summary.strip(), body.status),
        ).fetchone()
        if body.quiz_question and len(body.quiz_options) >= 2:
            conn.execute(
                "insert into quizzes (lesson_id, question, visual_cue, options, correct_index) values (%s,%s,%s,%s,%s)",
                (lesson["id"], body.quiz_question.strip(), body.quiz_cue, Jsonb(body.quiz_options), body.quiz_correct_index),
            )
    return lesson


@router.put("/teacher/lessons/{lid}")
def teacher_update_lesson(lid: uuid.UUID, body: LessonManageIn, user: dict = Depends(require_role("educator"))):
    with pool.connection() as conn:
        _require_appointed_educator(conn, user["id"])
        cur = conn.execute(
            """update lessons l
               set chapter=%s, title=%s, description=%s, order_index=%s, video_url=%s, captions_vtt=%s,
                   notes_url=%s, slides_url=%s, image_url=%s, visual_summary=%s, status=%s
               from courses c
               where l.id=%s and l.course_id = c.id and c.teacher_id=%s""",
            (body.chapter, body.title.strip(), body.description, body.order_index, body.video_url,
             body.captions_vtt, body.notes_url, body.slides_url, body.image_url, body.visual_summary.strip(),
             body.status, lid, user["id"]),
        )
        if cur.rowcount == 0:
            raise HTTPException(404, "Lesson not found in your assigned classes")
    return {"ok": True}


@router.delete("/teacher/lessons/{lid}")
def teacher_delete_lesson(lid: uuid.UUID, user: dict = Depends(require_role("educator"))):
    with pool.connection() as conn:
        _require_appointed_educator(conn, user["id"])
        cur = conn.execute(
            "delete from lessons l using courses c where l.id=%s and l.course_id = c.id and c.teacher_id=%s",
            (lid, user["id"]),
        )
        if cur.rowcount == 0:
            raise HTTPException(404, "Lesson not found")
    return {"ok": True}


@router.post("/teacher/assignments", status_code=201)
def teacher_create_assignment(body: AssignmentCreateIn, user: dict = Depends(require_role("educator"))):
    with pool.connection() as conn:
        _require_appointed_educator(conn, user["id"])
        if not conn.execute("select 1 from courses where id=%s and teacher_id=%s", (body.course_id, user["id"])).fetchone():
            raise HTTPException(403, "Course is not assigned to you")
        return conn.execute(
            """insert into assignments (course_id, teacher_id, title, instructions, attachment_url, deadline, max_marks)
               values (%s,%s,%s,%s,%s,%s,%s) returning id::text as id""",
            (body.course_id, user["id"], body.title.strip(), body.instructions.strip(),
             body.attachment_url, body.deadline, body.max_marks),
        ).fetchone()


@router.patch("/teacher/assignment-submissions/{sid}/evaluate")
def evaluate_assignment(sid: uuid.UUID, body: SubmissionEvalIn, user: dict = Depends(require_role("educator"))):
    with pool.connection() as conn:
        _require_appointed_educator(conn, user["id"])
        cur = conn.execute(
            """update assignment_submissions sub
               set marks=%s, feedback=%s, status='evaluated', evaluated_at=now()
               from assignments a join courses c on c.id = a.course_id
               where sub.id=%s and sub.assignment_id = a.id and c.teacher_id=%s""",
            (body.marks, body.feedback.strip(), sid, user["id"]),
        )
        if cur.rowcount == 0:
            raise HTTPException(404, "Submission not found")
    return {"ok": True}


@router.post("/teacher/exams", status_code=201)
def teacher_create_exam(body: ExamCreateIn, user: dict = Depends(require_role("educator"))):
    with pool.connection() as conn:
        _require_appointed_educator(conn, user["id"])
        if not conn.execute("select 1 from courses where id=%s and teacher_id=%s", (body.course_id, user["id"])).fetchone():
            raise HTTPException(403, "Course is not assigned to you")
        ex = conn.execute(
            """insert into exams (course_id, teacher_id, title, instructions, duration_minutes, scheduled_at, results_published)
               values (%s,%s,%s,%s,%s,%s,true) returning id::text as id""",
            (body.course_id, user["id"], body.title.strip(), body.instructions, body.duration_minutes, body.scheduled_at),
        ).fetchone()
        for q in body.questions:
            conn.execute(
                "insert into exam_questions (exam_id, q_type, prompt, image_url, options, correct_index, max_marks) values (%s,%s,%s,%s,%s,%s,%s)",
                (ex["id"], q.q_type, q.prompt.strip(), q.image_url, Jsonb(q.options), q.correct_index, q.max_marks),
            )
    return ex


@router.patch("/teacher/exam-submissions/{sid}/evaluate")
def evaluate_exam(sid: uuid.UUID, body: ExamEvalIn, user: dict = Depends(require_role("educator"))):
    with pool.connection() as conn:
        _require_appointed_educator(conn, user["id"])
        cur = conn.execute(
            """update exam_submissions es
               set total_marks=%s, teacher_remarks=%s, status='evaluated', evaluated_at=now()
               from exams ex join courses c on c.id = ex.course_id
               where es.id=%s and es.exam_id = ex.id and c.teacher_id=%s""",
            (body.total_marks, body.teacher_remarks.strip(), sid, user["id"]),
        )
        if cur.rowcount == 0:
            raise HTTPException(404, "Exam submission not found")
    return {"ok": True}


@router.post("/school/attendance")
def mark_attendance(body: AttendanceMarkIn, user: dict = Depends(current_user)):
    is_adm = _is_admin_user(user)
    with pool.connection() as conn:
        if not is_adm:
            _require_appointed_educator(conn, user["id"])
            if not conn.execute("select 1 from courses where id=%s and teacher_id=%s", (body.course_id, user["id"])).fetchone():
                raise HTTPException(403, "Course is not assigned to you")
        conn.execute(
            """insert into attendance (course_id, student_id, session_date, status, marked_by)
               values (%s,%s,%s,%s,%s)
               on conflict (course_id, student_id, session_date)
               do update set status=excluded.status, marked_by=excluded.marked_by""",
            (body.course_id, body.student_id, body.session_date, body.status, user["id"]),
        )
    return {"ok": True}


@router.post("/teacher/remarks", status_code=201)
def add_student_remark(body: RemarkIn, user: dict = Depends(require_role("educator"))):
    with pool.connection() as conn:
        _require_appointed_educator(conn, user["id"])
        if not conn.execute("select 1 from courses where id=%s and teacher_id=%s", (body.course_id, user["id"])).fetchone():
            raise HTTPException(403, "Course is not assigned to you")
        return conn.execute(
            "insert into student_remarks (student_id, course_id, teacher_id, remark) values (%s,%s,%s,%s) returning id::text as id",
            (body.student_id, body.course_id, user["id"], body.remark.strip()),
        ).fetchone()


@router.post("/school/announcements", status_code=201)
def post_announcement(body: AnnouncementIn, user: dict = Depends(current_user)):
    is_adm = _is_admin_user(user)
    if not is_adm and user["role"] != "educator":
        raise HTTPException(403, "Only educators or admins can publish announcements")
    with pool.connection() as conn:
        if not is_adm:
            _require_appointed_educator(conn, user["id"])
            if not body.course_id or not conn.execute("select 1 from courses where id=%s and teacher_id=%s", (body.course_id, user["id"])).fetchone():
                raise HTTPException(403, "Educators can post announcements to their assigned classes")
        return conn.execute(
            "insert into announcements (course_id, author_id, title, body, target_role) values (%s,%s,%s,%s,%s) returning id::text as id",
            (body.course_id, user["id"], body.title.strip(), body.body.strip(), body.target_role),
        ).fetchone()


# ---------- ADMIN PORTAL ENDPOINTS ----------
@router.get("/admin/portal")
def admin_portal(_: dict = Depends(_require_admin)):
    with pool.connection() as conn:
        admissions = conn.execute(
            """select u.id::text as user_id, u.full_name, u.email, u.phone, u.location,
                      sp.application_id, sp.dob, sp.age, sp.parent_name, sp.parent_contact, sp.parent_consent,
                      sp.address, sp.previous_school, sp.previous_education, sp.applying_grade, sp.section,
                      sp.preferred_sign_language, sp.accessibility_prefs, sp.admission_status, sp.admission_notes,
                      u.created_at
               from users u join student_profiles sp on sp.user_id = u.id
               order by (sp.admission_status in ('submitted','under_review','documents_required','approved')) desc, u.created_at desc"""
        ).fetchall()
        for a in admissions:
            a["documents"] = conn.execute(
                "select id::text as id, filename from files where owner_id=%s and kind='admission_doc' and uploaded",
                (a["user_id"],),
            ).fetchall()

        educators = conn.execute(
            """select u.id::text as user_id, u.full_name, u.email, u.phone, u.location,
                      e.dob, e.qualifications, e.experience_years, e.subjects, e.sign_language, e.isl_level,
                      e.spoken_languages, e.school_approved, e.recruitment_status, e.recruitment_notes,
                      e.onchain_tx_hash, e.verification::text as verification, u.created_at
               from users u join educator_profiles e on e.user_id = u.id
               order by (e.recruitment_status in ('submitted','under_review','interview_scheduled','selected')) desc, u.created_at desc"""
        ).fetchall()
        for ed in educators:
            ed["documents"] = conn.execute(
                "select id::text as id, kind, filename, review_status from files where owner_id=%s and kind in ('certificate','resume','intro_video') and uploaded",
                (ed["user_id"],),
            ).fetchall()

        courses = conn.execute(
            """select c.id::text as id, c.grade, c.section, c.subject, c.title, c.description, c.is_published,
                      c.teacher_id::text as teacher_id, u.full_name as teacher_name,
                      (select count(*) from lessons l where l.course_id = c.id) as lesson_count
               from courses c left join users u on u.id = c.teacher_id
               order by c.grade asc, c.section asc, c.subject asc"""
        ).fetchall()

        timetable = conn.execute(
            """select ts.id::text as id, ts.course_id::text as course_id, ts.day_of_week,
                      ts.start_time, ts.end_time, ts.room_label, c.grade, c.section, c.subject
               from timetable_slots ts join courses c on c.id = ts.course_id
               order by c.grade, ts.day_of_week, ts.start_time"""
        ).fetchall()

        exams = conn.execute(
            """select ex.id::text as id, ex.title, ex.results_published, ex.scheduled_at, c.grade, c.subject,
                      (select count(*) from exam_submissions es where es.exam_id = ex.id) as submissions
               from exams ex join courses c on c.id = ex.course_id order by ex.created_at desc"""
        ).fetchall()

        announcements = conn.execute(
            "select id::text as id, title, body, target_role, created_at from announcements order by created_at desc limit 20"
        ).fetchall()

        certs = conn.execute(
            """select c.id::text as id, c.cert_code, c.cert_hash, c.status, c.issue_tx_hash, c.issued_at,
                      u.full_name as student_name, co.title as course_title
               from certificates c join users u on u.id = c.student_id join courses co on co.id = c.course_id
               order by c.issued_at desc limit 50"""
        ).fetchall()

    return {
        "stats": {
            "total_students": len(admissions),
            "enrolled_students": sum(1 for a in admissions if a["admission_status"] == "enrolled"),
            "pending_admissions": sum(1 for a in admissions if a["admission_status"] in ("submitted", "under_review", "documents_required", "approved")),
            "total_educators": len(educators),
            "appointed_educators": sum(1 for e in educators if e["recruitment_status"] in ("appointed", "active") or e["school_approved"]),
            "total_courses": len(courses),
            "certificates_issued": len(certs),
        },
        "admissions": admissions,
        "educators": educators,
        "courses": courses,
        "timetable": timetable,
        "exams": exams,
        "announcements": announcements,
        "certificates": certs,
        "blockchain": chain.health(),
    }


@router.patch("/admin/admissions/{uid}")
def admin_update_admission(uid: uuid.UUID, body: AdminAdmissionIn, _: dict = Depends(_require_admin)):
    with pool.connection() as conn:
        cur = conn.execute(
            """update student_profiles
               set admission_status=%s,
                   applying_grade=coalesce(%s, applying_grade),
                   section=coalesce(%s, section),
                   admission_notes=%s
               where user_id=%s""",
            (body.admission_status, body.applying_grade, body.section, body.admission_notes, uid),
        )
        if cur.rowcount == 0:
            raise HTTPException(404, "Student admission record not found")
    return {"ok": True}


@router.patch("/admin/educators/{uid}/recruitment")
def admin_update_recruitment(uid: uuid.UUID, body: AdminRecruitmentIn, _: dict = Depends(_require_admin)):
    appointed = body.recruitment_status in ("appointed", "active")
    tx_hash = None
    try:
        if body.recruitment_status in ("appointed", "active", "inactive", "rejected"):
            res = chain.approve_teacher(str(uid), appointed)
            tx_hash = res.get("txHash")
    except HTTPException:
        pass  # Allow DB recruitment update even if Hardhat bridge isn't running
    with pool.connection() as conn:
        cur = conn.execute(
            """update educator_profiles
               set recruitment_status=%s,
                   recruitment_notes=%s,
                   school_approved=%s,
                   onchain_tx_hash=coalesce(%s, onchain_tx_hash)
               where user_id=%s""",
            (body.recruitment_status, body.recruitment_notes, appointed, tx_hash, uid),
        )
        if cur.rowcount == 0:
            raise HTTPException(404, "Educator application not found")
    return {"ok": True, "school_approved": appointed, "tx_hash": tx_hash}


@router.patch("/admin/courses/{cid}")
def admin_update_course(cid: uuid.UUID, body: AdminCourseIn, _: dict = Depends(_require_admin)):
    with pool.connection() as conn:
        cur = conn.execute(
            """update courses set grade=%s, section=%s, subject=%s, title=%s, description=%s, teacher_id=%s, is_published=%s
               where id=%s""",
            (body.grade, body.section, body.subject, body.title.strip(), body.description.strip(), body.teacher_id, body.is_published, cid),
        )
        if cur.rowcount == 0:
            raise HTTPException(404, "Course not found")
    return {"ok": True}


@router.post("/admin/timetable", status_code=201)
def admin_add_timetable_slot(body: TimetableSlotIn, _: dict = Depends(_require_admin)):
    with pool.connection() as conn:
        if not conn.execute("select 1 from courses where id=%s", (body.course_id,)).fetchone():
            raise HTTPException(404, "Course not found")
        return conn.execute(
            """insert into timetable_slots (course_id, day_of_week, start_time, end_time, room_label)
               values (%s,%s,%s,%s,%s) returning id::text as id""",
            (body.course_id, body.day_of_week, body.start_time.strip(), body.end_time.strip(), body.room_label.strip()),
        ).fetchone()


@router.delete("/admin/timetable/{tid}")
def admin_delete_timetable_slot(tid: uuid.UUID, _: dict = Depends(_require_admin)):
    with pool.connection() as conn:
        conn.execute("delete from timetable_slots where id=%s", (tid,))
    return {"ok": True}


@router.patch("/admin/exams/{eid}/publish")
def admin_publish_exam_results(eid: uuid.UUID, _: dict = Depends(_require_admin)):
    with pool.connection() as conn:
        conn.execute("update exams set results_published = not results_published where id=%s", (eid,))
    return {"ok": True}
