import secrets
import uuid
from typing import Literal

import psycopg.errors
from fastapi import APIRouter, Depends, HTTPException
from psycopg.types.json import Jsonb
from pydantic import BaseModel, EmailStr, Field

from .core import current_user, hash_password, pool

router = APIRouter()


def _is_admin_user(user: dict) -> bool:
    from .main import _is_admin
    return _is_admin(user)


def _require_admin(user: dict = Depends(current_user)) -> dict:
    if not _is_admin_user(user):
        raise HTTPException(403, "Admins only")
    return user


class SectionTeacherIn(BaseModel):
    teacher_id: uuid.UUID | None = None


class StudentAllocateIn(BaseModel):
    grade: int = Field(1, ge=1, le=10)
    section: Literal["A", "B"] = "A"
    action: Literal["approve", "reject"] = "approve"
    admin_notes: str | None = Field(None, max_length=500)


class StudentTransferIn(BaseModel):
    target_grade: int = Field(ge=1, le=10)
    target_section: Literal["A", "B"]


class AdminAddTeacherIn(BaseModel):
    full_name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    location: str | None = Field(None, max_length=120)
    phone: str | None = Field(None, max_length=40)
    qualifications: list[str] = ["B.Ed Special Education"]
    subjects: list[str] = ["Mathematics", "Science"]
    experience_years: int = Field(2, ge=0, le=60)
    isl_level: str = Field("Native / Fluent", max_length=80)
    assign_grade: int | None = Field(None, ge=1, le=10)
    assign_section: Literal["A", "B"] | None = None


@router.get("/admin/sections-overview")
def admin_sections_overview(_: dict = Depends(_require_admin)):
    with pool.connection() as conn:
        sec_rows = conn.execute(
            """select ss.id::text as id, ss.grade, ss.section, ss.max_capacity,
                      ss.teacher_id::text as teacher_id, u.full_name as teacher_name, u.email as teacher_email
               from school_sections ss
               left join users u on u.id = ss.teacher_id
               order by ss.grade asc, ss.section asc"""
        ).fetchall()

        enrolled_students = conn.execute(
            """select u.id::text as user_id, u.full_name, u.email, u.phone,
                      sp.application_id, sp.dob, sp.parent_name, sp.parent_contact,
                      sp.previous_school, sp.applying_grade as grade, sp.section,
                      sp.preferred_sign_language, sp.admission_status,
                      coalesce((select round(avg(case when att.status in ('present','late') then 100.0 else 0.0 end))
                                from attendance att where att.student_id = u.id), 100) as attendance_pct,
                      (select count(*) from student_progress prog where prog.student_id = u.id and (prog.video_completed or prog.quiz_passed)) as lessons_completed,
                      (select round(avg(es.total_marks * 100.0 / nullif(es.max_marks, 0)))
                         from exam_submissions es where es.student_id = u.id) as avg_exam_pct
               from users u
               join student_profiles sp on sp.user_id = u.id
               where u.role = 'student' and sp.admission_status = 'enrolled'
               order by sp.applying_grade asc, sp.section asc, u.full_name asc"""
        ).fetchall()

        by_key = {}
        for st in enrolled_students:
            by_key.setdefault((st["grade"], st["section"]), []).append(st)

        classes_map = {}
        total_capacity = 0
        total_enrolled = 0
        for s in sec_rows:
            studs = by_key.get((s["grade"], s["section"]), [])
            cap = s["max_capacity"] or 15
            cnt = len(studs)
            total_capacity += cap
            total_enrolled += cnt
            sec_obj = {
                **s,
                "enrolled_count": cnt,
                "available_seats": max(0, cap - cnt),
                "students": studs,
            }
            classes_map.setdefault(s["grade"], {"grade": s["grade"], "sections": [], "enrolled_count": 0, "max_capacity": 0})
            classes_map[s["grade"]]["sections"].append(sec_obj)
            classes_map[s["grade"]]["enrolled_count"] += cnt
            classes_map[s["grade"]]["max_capacity"] += cap

        pending_students = conn.execute(
            """select u.id::text as user_id, u.full_name, u.email, u.created_at,
                      sp.application_id, sp.dob, sp.parent_name, sp.parent_contact,
                      sp.previous_school, sp.applying_grade, sp.section, sp.admission_status, sp.admission_notes
               from users u join student_profiles sp on sp.user_id = u.id
               where u.role = 'student' and sp.admission_status <> 'enrolled'
               order by (sp.admission_status = 'pending_allocation') desc, u.created_at desc"""
        ).fetchall()

        teachers = conn.execute(
            """select u.id::text as user_id, u.full_name, u.email, u.phone, u.location, u.account_active,
                      ep.subjects, ep.qualifications, ep.experience_years, ep.isl_level,
                      ep.school_approved, ep.recruitment_status, ep.is_demo,
                      (select count(*) from lessons l join courses c on c.id = l.course_id
                         where c.teacher_id = u.id and l.status = 'published') as published_lessons,
                      (select count(*) from assignment_submissions sub join assignments a on a.id = sub.assignment_id
                         where a.teacher_id = u.id and sub.status = 'evaluated') as assignments_evaluated,
                      (select count(*) from exam_submissions es join exams ex on ex.id = es.exam_id
                         where ex.teacher_id = u.id and es.status = 'evaluated') as exams_evaluated
               from users u join educator_profiles ep on ep.user_id = u.id
               where u.role = 'educator'
               order by ep.school_approved desc, u.full_name asc"""
        ).fetchall()

        secs_by_teacher = {}
        for s in sec_rows:
            if s["teacher_id"]:
                cnt = len(by_key.get((s["grade"], s["section"]), []))
                secs_by_teacher.setdefault(s["teacher_id"], []).append({
                    "grade": s["grade"],
                    "section": s["section"],
                    "enrolled_count": cnt,
                    "max_capacity": s["max_capacity"],
                })

        for t in teachers:
            assigned = secs_by_teacher.get(t["user_id"], [])
            t["assigned_sections"] = assigned
            t["student_count"] = sum(x["enrolled_count"] for x in assigned)

    return {
        "summary": {
            "total_classes": len(classes_map),
            "total_sections": len(sec_rows),
            "total_capacity": total_capacity,
            "total_enrolled": total_enrolled,
            "available_seats": max(0, total_capacity - total_enrolled),
            "approved_teachers": sum(1 for t in teachers if t["school_approved"] or t["recruitment_status"] in ("appointed", "active")),
            "pending_students": sum(1 for p in pending_students if p["admission_status"] != "rejected"),
        },
        "classes": [classes_map[g] for g in sorted(classes_map.keys())],
        "pending_students": pending_students,
        "teachers": teachers,
    }


@router.patch("/admin/sections/{grade}/{section}/teacher")
def assign_section_teacher(grade: int, section: Literal["A", "B"], body: SectionTeacherIn, _: dict = Depends(_require_admin)):
    if not 1 <= grade <= 10:
        raise HTTPException(422, "Grade must be between 1 and 10")
    with pool.connection() as conn:
        if body.teacher_id is not None:
            t = conn.execute(
                """select u.id from users u join educator_profiles ep on ep.user_id = u.id
                   where u.id=%s and u.role='educator' and (ep.school_approved or ep.recruitment_status in ('appointed','active'))""",
                (body.teacher_id,),
            ).fetchone()
            if not t:
                raise HTTPException(404, "Approved educator not found")
        cur = conn.execute(
            "update school_sections set teacher_id=%s where grade=%s and section=%s",
            (body.teacher_id, grade, section),
        )
        if cur.rowcount == 0:
            raise HTTPException(404, "Section not found")
        conn.execute(
            "update courses set teacher_id=%s where grade=%s and section=%s",
            (body.teacher_id, grade, section),
        )
    return {"ok": True, "grade": grade, "section": section, "teacher_id": str(body.teacher_id) if body.teacher_id else None}


def _check_section_seat(conn, grade: int, section: str, exclude_student_id: uuid.UUID):
    sec = conn.execute(
        "select max_capacity, teacher_id from school_sections where grade=%s and section=%s",
        (grade, section),
    ).fetchone()
    if not sec:
        raise HTTPException(404, f"Class {grade} Section {section} not found")
    cnt_row = conn.execute(
        """select count(*) as n from student_profiles
           where admission_status='enrolled' and applying_grade=%s and section=%s and user_id <> %s""",
        (grade, section, exclude_student_id),
    ).fetchone()
    if cnt_row["n"] >= sec["max_capacity"]:
        raise HTTPException(
            409,
            f"Class {grade} Section {section} has reached maximum capacity ({sec['max_capacity']}/{sec['max_capacity']} seats). Please choose another section.",
        )
    return sec


@router.post("/admin/students/{uid}/allocate")
def allocate_student_section(uid: uuid.UUID, body: StudentAllocateIn, _: dict = Depends(_require_admin)):
    with pool.connection() as conn:
        sp = conn.execute("select user_id from student_profiles where user_id=%s", (uid,)).fetchone()
        if not sp:
            raise HTTPException(404, "Student not found")
        if body.action == "reject":
            conn.execute(
                "update student_profiles set admission_status='rejected', admission_notes=%s where user_id=%s",
                (body.admin_notes or "Allocation rejected by Admin.", uid),
            )
            return {"ok": True, "status": "rejected"}

        sec = _check_section_seat(conn, body.grade, body.section, uid)
        conn.execute(
            """update student_profiles
               set applying_grade=%s, section=%s, admission_status='enrolled', admission_notes=%s
               where user_id=%s""",
            (body.grade, body.section, body.admin_notes or f"Allocated to Class {body.grade} Section {body.section}.", uid),
        )
        conn.execute(
            """update admission_applications
               set applying_grade=%s, assigned_section=%s, status='enrolled'
               where student_user_id=%s""",
            (body.grade, body.section, uid),
        )
    return {"ok": True, "status": "enrolled", "grade": body.grade, "section": body.section, "teacher_id": str(sec["teacher_id"]) if sec["teacher_id"] else None}


@router.post("/admin/students/{uid}/transfer")
def transfer_student_section(uid: uuid.UUID, body: StudentTransferIn, _: dict = Depends(_require_admin)):
    with pool.connection() as conn:
        sp = conn.execute("select admission_status from student_profiles where user_id=%s", (uid,)).fetchone()
        if not sp or sp["admission_status"] != "enrolled":
            raise HTTPException(409, "Only enrolled students can be transferred between sections")
        _check_section_seat(conn, body.target_grade, body.target_section, uid)
        conn.execute(
            """update student_profiles
               set applying_grade=%s, section=%s, admission_notes=%s
               where user_id=%s""",
            (body.target_grade, body.target_section, f"Transferred to Class {body.target_grade} Section {body.target_section}.", uid),
        )
        conn.execute(
            "update admission_applications set applying_grade=%s, assigned_section=%s where student_user_id=%s",
            (body.target_grade, body.target_section, uid),
        )
    return {"ok": True, "grade": body.target_grade, "section": body.target_section}


@router.post("/admin/teachers", status_code=201)
def admin_add_teacher(body: AdminAddTeacherIn, _: dict = Depends(_require_admin)):
    if len(body.password.encode()) > 72:
        raise HTTPException(422, "Password exceeds 72-byte bcrypt limit")
    clean = lambda xs: [x.strip() for x in xs if x.strip()]
    try:
        with pool.connection() as conn:
            u = conn.execute(
                """insert into users (full_name, email, password_hash, role, location, phone, account_active)
                   values (%s,%s,%s,'educator'::user_role,%s,%s,true)
                   returning id::text as id""",
                (body.full_name.strip(), body.email.lower(), hash_password(body.password), body.location, body.phone),
            ).fetchone()
            conn.execute(
                """insert into educator_profiles (
                     user_id, qualifications, experience_years, subjects, sign_language, isl_level,
                     spoken_languages, school_approved, recruitment_status, verification
                   ) values (%s,%s,%s,%s,'Indian Sign Language (ISL)',%s,array['ISL','English'],true,'active','verified'::verify_status)""",
                (u["id"], Jsonb(clean(body.qualifications)), body.experience_years, clean(body.subjects), body.isl_level),
            )
            if body.assign_grade and body.assign_section:
                conn.execute(
                    "update school_sections set teacher_id=%s where grade=%s and section=%s",
                    (u["id"], body.assign_grade, body.assign_section),
                )
                conn.execute(
                    "update courses set teacher_id=%s where grade=%s and section=%s",
                    (u["id"], body.assign_grade, body.assign_section),
                )
    except psycopg.errors.UniqueViolation:
        raise HTTPException(409, "An educator account with this email already exists")
    return {"ok": True, "user_id": u["id"]}


@router.delete("/admin/teachers/{uid}")
def admin_remove_teacher(uid: uuid.UUID, _: dict = Depends(_require_admin)):
    with pool.connection() as conn:
        cur = conn.execute(
            "update educator_profiles set school_approved=false, recruitment_status='inactive' where user_id=%s",
            (uid,),
        )
        if cur.rowcount == 0:
            raise HTTPException(404, "Teacher not found")
        conn.execute("update users set account_active=false where id=%s and role='educator'", (uid,))
        conn.execute("update school_sections set teacher_id=null where teacher_id=%s", (uid,))
        conn.execute("update courses set teacher_id=null where teacher_id=%s", (uid,))
    return {"ok": True}
