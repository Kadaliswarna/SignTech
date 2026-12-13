import datetime as dt
import os
os.environ.setdefault("DATABASE_URL", "postgresql://x:y@localhost/z")
os.environ.setdefault("JWT_SECRET", "test-secret-key-with-sufficient-length-32b")
import jwt
import pytest
from fastapi import HTTPException
from pydantic import ValidationError
from starlette.requests import Request

from app.chain import key_hash
from app.core import JWT_SECRET, _token_stale, hash_password, make_token, require_role, verify_password
from app.main import ChangePasswordIn, CourseIn, EduProfileIn, LessonIn, ProgressReviewIn, RegisterIn, ResetPasswordIn, _profile_completion
from app.school_routes import AdminAdmissionIn, AdminRecruitmentIn, AssignmentCreateIn, ExamCreateIn, ExamQuestionIn, LessonManageIn
from app.admissions_routes import AdminAppReviewIn, PublicEducatorAppIn, PublicStudentAdmissionIn, VerifyPaymentIn, _sign_gateway
from app.sections_routes import AdminAddTeacherIn, SectionTeacherIn, StudentAllocateIn, StudentTransferIn
from app.ratelimit import limit
from app.storage import local_file_path, verify_sig


def req(ip="1.1.1.1"):
    return Request({"type": "http", "client": (ip, 1), "headers": []})


def test_rate_limit_blocks_after_max():
    dep = limit("t_block", 3, 60)
    for _ in range(3):
        dep(req())
    with pytest.raises(HTTPException) as e:
        dep(req())
    assert e.value.status_code == 429


def test_rate_limit_is_per_ip():
    dep = limit("t_ip", 1, 60)
    dep(req("2.2.2.2"))
    dep(req("3.3.3.3"))  # a different visitor is unaffected


def good(**kw):
    return dict(full_name="Asha Rao", email="asha@example.com", password="longenough1", role="student", **kw)


def test_valid_registration_accepted():
    assert RegisterIn(**good()).role == "student"


def test_role_specific_registration_fields():
    edu = RegisterIn(
        full_name="Ananya",
        email="ananya@example.com",
        password="longenough1",
        role="educator",
        qualifications=["M.Sc", "B.Ed"],
        subjects=["Mathematics"],
        experience_years=5,
        sign_language="ISL",
        isl_level="Native / Fluent",
        spoken_languages=["English"],
        location="Bengaluru",
    )
    stu = RegisterIn(
        full_name="Kabir",
        email="kabir@example.com",
        password="longenough1",
        role="student",
        applying_grade=8,
        previous_school="Deaf School Pune",
        learning_interests=["Python", "Math"],
        preferred_sign_language="ISL",
        location="Pune",
    )
    assert edu.experience_years == 5
    assert edu.isl_level == "Native / Fluent"
    assert stu.preferred_sign_language == "ISL"
    assert stu.applying_grade == 8


@pytest.mark.parametrize("change", [dict(password="short"), dict(password="é" * 40), dict(role="admin"), dict(role="institution"), dict(email="nope")])
def test_bad_registration_rejected(change):
    with pytest.raises(ValidationError):
        RegisterIn(**{**good(), **change})


def test_password_hashing_and_jwt_remember_me():
    hashed = hash_password("SecretPass123!")
    assert hashed != "SecretPass123!"
    assert verify_password("SecretPass123!", hashed)
    assert not verify_password("WrongPass!", hashed)

    short_tok = jwt.decode(make_token("u1", "student", remember_me=False), JWT_SECRET, algorithms=["HS256"])
    long_tok = jwt.decode(make_token("u1", "student", remember_me=True), JWT_SECRET, algorithms=["HS256"])
    assert long_tok["exp"] > short_tok["exp"]
    assert short_tok["role"] == "student"


def test_token_stale_after_password_reset():
    now = dt.datetime.now(dt.timezone.utc)
    old_iat = (now - dt.timedelta(minutes=5)).timestamp()
    new_iat = (now + dt.timedelta(seconds=5)).timestamp()
    assert _token_stale(old_iat, now) is True
    assert _token_stale(new_iat, now) is False


def test_reset_password_rejects_long_pw():
    with pytest.raises(ValidationError):
        ResetPasswordIn(token="valid-token-value", new_password="é" * 40)


def test_role_guard_blocks_wrong_role():
    guard = require_role("educator")
    assert guard({"id": "1", "role": "educator"})["role"] == "educator"
    with pytest.raises(HTTPException) as e:
        guard({"id": "2", "role": "student"})
    assert e.value.status_code == 403


def test_valid_educator_profile_with_hourly_fee():
    p = EduProfileIn(
        headline="ISL Math Tutor",
        location="Bengaluru, Karnataka",
        subjects=["Mathematics", "Science"],
        sign_language="ISL, ASL",
        spoken_languages=["English", "Hindi"],
        teaching_mode="both",
        availability=["Mon", "Wed", "Fri"],
        time_slots="9:00 AM - 12:00 PM",
        hourly_fee=800,
        currency="INR",
    )
    assert p.hourly_fee == 800
    assert p.currency == "INR"
    assert p.time_slots == "9:00 AM - 12:00 PM"


@pytest.mark.parametrize("bad", [dict(hourly_fee=-10), dict(currency="XYZ"), dict(teaching_mode="hybrid")])
def test_bad_educator_profile_rejected(bad):
    with pytest.raises(ValidationError):
        EduProfileIn(**bad)


def test_school_portal_models_and_guards():
    adm = AdminAdmissionIn(admission_status="enrolled", applying_grade=8, section="A", admission_notes="Verified birth cert")
    rec = AdminRecruitmentIn(recruitment_status="appointed", recruitment_notes="ISL interview cleared")
    asg = AssignmentCreateIn(
        course_id="00000000-0000-4000-b000-000000000001",
        title="Optics Diagram Sheet",
        instructions="Draw refraction rays and label focal length clearly.",
        max_marks=50,
    )
    ex = ExamCreateIn(
        course_id="00000000-0000-4000-b000-000000000001",
        title="Mid-Term Science Test",
        duration_minutes=45,
        questions=[ExamQuestionIn(q_type="mcq", prompt="Unit of focal length?", options=["Metre", "Newton"], correct_index=0, max_marks=5)],
    )
    lm = LessonManageIn(
        course_id="00000000-0000-4000-b000-000000000001",
        chapter="Chapter 2",
        title="Light Refraction",
        visual_summary="Refraction bends light through glass and water.",
        status="draft",
    )
    assert adm.admission_status == "enrolled"
    assert rec.recruitment_status == "appointed"
    assert asg.max_marks == 50
    assert ex.duration_minutes == 45
    assert lm.status == "draft"
    assert ChangePasswordIn(current_password="OldPassword1!", new_password="NewPassword1!").new_password == "NewPassword1!"
    with pytest.raises(ValidationError):
        AdminAdmissionIn(admission_status="enrolled", applying_grade=15)


def test_under_18_student_requires_parent_consent():
    with pytest.raises(ValidationError):
        RegisterIn(full_name="Minor Student", email="m1@example.com", password="longenough1", role="student", age=15, parent_consent=False)
    with pytest.raises(ValidationError):
        RegisterIn(full_name="Minor Student", email="m2@example.com", password="longenough1", role="student", age=15, parent_consent=True)
    ok = RegisterIn(
        full_name="Minor Student",
        email="m3@example.com",
        password="longenough1",
        role="student",
        age=15,
        parent_consent=True,
        parent_name="Meena Rao",
        parent_contact="+91-9800000001",
    )
    assert ok.parent_consent is True


def test_course_lesson_and_anonymized_chain_keys():
    for g in (1, 5, 7, 8, 10):
        c = CourseIn(grade=g, subject="Maths", title=f"Class {g} Algebra", description="Visual maths in ISL.")
        assert c.grade == g
    for bad_g in (0, 11):
        with pytest.raises(ValidationError):
            CourseIn(grade=bad_g, subject="Maths", title="Invalid Grade", description="Out of range grade.")
    l = LessonIn(
        course_id="00000000-0000-4000-b000-000000000001",
        title="Balancing Equations",
        video_url="/sample-videos/isl-math.webm",
        captions_vtt="/sample-videos/isl-math.vtt",
        visual_summary="Use balance scale reasoning.",
    )
    assert l.order_index == 1
    k = key_hash("cert", "ST-001")
    assert k.startswith("0x") and len(k) == 66


def test_educator_profile_completion_and_local_storage_guard():
    empty = _profile_completion({"full_name": "Asha"}, [])
    full = _profile_completion(
        {
            "full_name": "Asha",
            "phone": "+91-98450-12345",
            "location": "Bengaluru",
            "avatar_url": "/avatars/edu-1.jpg",
            "headline": "ISL Educator",
            "bio": "Teaching Maths in ISL",
            "qualifications": ["B.Ed"],
            "subjects": ["Maths"],
            "isl_level": "Advanced (RCI Certified)",
            "spoken_languages": ["English"],
            "previous_experience": "6 years in inclusive schools",
            "intro_video_url": "/sample-videos/isl-math.webm",
        },
        [{"kind": "certificate"}, {"kind": "resume"}],
    )
    assert empty["percent"] < 20
    assert full["percent"] == 100
    assert ProgressReviewIn(teacher_feedback="Well done!").teacher_feedback == "Well done!"
    with pytest.raises(HTTPException):
        local_file_path("avatars", "../../etc/passwd")
    assert verify_sig("test", "bad-sig") is False


def test_admissions_payment_hmac_and_recruitment_models():
    pa = PublicStudentAdmissionIn(student_name="Asha", applying_grade=6, preferred_sign_language="ISL")
    pe = PublicEducatorAppIn(full_name="Deepak", email="deepak@example.com", qualifications=["B.Ed"], subjects=["Maths"])
    rev = AdminAppReviewIn(status="approved", applying_grade=6, fee_amount=10000, concession_amount=2000, scholarship_waiver=False)
    sig = _sign_gateway("ord_1", "pay_1", 8000)
    vp = VerifyPaymentIn(invoice_id="00000000-0000-4000-b000-000000000001", order_id="ord_1", payment_id="pay_1", signature=sig)
    assert pa.applying_grade == 6
    assert pe.subjects == ["Maths"]
    assert rev.concession_amount == 2000
    assert vp.signature == sig
    assert RegisterIn(full_name="Meena Parent", email="p@example.com", password="longenough1", role="parent").role == "parent"


def test_class_section_and_allocation_models():
    al = StudentAllocateIn(grade=3, section="B", action="approve")
    tr = StudentTransferIn(target_grade=5, target_section="A")
    st = SectionTeacherIn(teacher_id="00000000-0000-4000-8000-000000000201")
    at = AdminAddTeacherIn(full_name="New ISL Teacher", email="newt@example.com", password="longenough1", assign_grade=4, assign_section="B")
    assert al.grade == 3 and al.section == "B"
    assert tr.target_grade == 5 and tr.target_section == "A"
    assert str(st.teacher_id).endswith("0201")
    assert at.assign_grade == 4 and at.assign_section == "B"
    with pytest.raises(ValidationError):
        StudentAllocateIn(grade=11, section="A")
    with pytest.raises(ValidationError):
        StudentTransferIn(target_grade=2, target_section="C")
