import datetime as _dt
import hashlib
import hmac
import os
import re
import secrets
import uuid
from typing import Literal

import psycopg.errors
from fastapi import APIRouter, Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials
from psycopg.types.json import Jsonb
from pydantic import BaseModel, EmailStr, Field, field_validator

from . import chain, mailer, storage
from .core import FRONTEND_ORIGIN, bearer, current_user, hash_password, make_token, pool, require_role
from .ratelimit import limit

router = APIRouter()

PAYMENT_GATEWAY_SECRET = os.getenv(
    "PAYMENT_GATEWAY_SECRET",
    hashlib.sha256((os.environ["JWT_SECRET"] + ":gateway").encode()).hexdigest(),
)
PAYMENT_GATEWAY_MODE = os.getenv("PAYMENT_GATEWAY_MODE", "sandbox")

DEFAULT_GRADE_FEES = {
    1: 8000, 2: 8000, 3: 8500, 4: 8500, 5: 9000,
    6: 10000, 7: 10000, 8: 12000, 9: 13500, 10: 15000,
}

_PUBLIC_MEDIA = {"application/pdf", "video/mp4", "video/webm", "image/png", "image/jpeg"}


def _optional_user(creds: HTTPAuthorizationCredentials | None = Depends(bearer)) -> dict | None:
    if not creds:
        return None
    try:
        return current_user(creds)
    except HTTPException:
        return None


def _is_admin_user(user: dict) -> bool:
    from .main import _is_admin
    return _is_admin(user)


def _require_admin(user: dict = Depends(current_user)) -> dict:
    if not _is_admin_user(user):
        raise HTTPException(403, "Admins only")
    return user


def _sign_gateway(order_id: str, payment_id: str, amount_inr: int) -> str:
    msg = f"{order_id}|{payment_id}|{amount_inr}".encode()
    return hmac.new(PAYMENT_GATEWAY_SECRET.encode(), msg, hashlib.sha256).hexdigest()


# ---------- Pydantic Schemas ----------
class ContactInquiryIn(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    role_interest: str | None = Field(None, max_length=60)
    subject: str = Field(min_length=3, max_length=160)
    message: str = Field(min_length=5, max_length=3000)


class PublicUploadIn(BaseModel):
    kind: Literal["admission_doc", "certificate", "resume", "intro_video"]
    filename: str = Field(min_length=1, max_length=200)
    content_type: str
    size_bytes: int = Field(gt=0)


class PublicStudentAdmissionIn(BaseModel):
    submitted_by_role: Literal["student", "parent"] = "student"
    student_name: str = Field(min_length=2, max_length=120)
    student_email: EmailStr | None = None
    student_phone: str | None = Field(None, max_length=40)
    dob: _dt.date | None = None
    age: int | None = Field(None, ge=5, le=120)
    guardian_name: str | None = Field(None, max_length=120)
    guardian_phone: str | None = Field(None, max_length=60)
    guardian_email: EmailStr | None = None
    relationship: str | None = Field(None, max_length=60)
    address: str | None = Field(None, max_length=400)
    location: str | None = Field(None, max_length=120)
    previous_school: str | None = Field(None, max_length=160)
    previous_education: str | None = Field(None, max_length=200)
    applying_grade: int = Field(8, ge=1, le=10)
    preferred_sign_language: str = Field("Indian Sign Language (ISL)", max_length=120)
    accessibility_prefs: str | None = Field(None, max_length=400)
    supporting_doc_ids: list[uuid.UUID] = []
    submit_now: bool = True


class TrackAdmissionIn(BaseModel):
    application_id: str = Field(min_length=4, max_length=40)
    tracking_code: str = Field(min_length=4, max_length=40)


class PublicEducatorAppIn(BaseModel):
    full_name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    phone: str | None = Field(None, max_length=40)
    dob: _dt.date | None = None
    location: str | None = Field(None, max_length=120)
    qualifications: list[str] = Field(min_length=1)
    experience_years: int = Field(0, ge=0, le=60)
    subjects: list[str] = Field(min_length=1)
    sign_language: str = Field("Indian Sign Language (ISL)", max_length=120)
    isl_level: str = Field("Native / Fluent", max_length=80)
    spoken_languages: list[str] = []
    previous_experience: str | None = Field(None, max_length=2000)
    certificate_file_ids: list[uuid.UUID] = []
    resume_file_id: uuid.UUID | None = None
    intro_video_url: str | None = Field(None, max_length=500)


class TrackEducatorIn(BaseModel):
    email: EmailStr


class ActivateEducatorIn(BaseModel):
    token: str = Field(min_length=10, max_length=256)
    new_password: str = Field(min_length=8, max_length=128)

    @field_validator("new_password")
    @classmethod
    def _pw_len(cls, v: str) -> str:
        if len(v.encode()) > 72:
            raise ValueError("Password is too long (72 bytes maximum)")
        return v


class CreateOrderIn(BaseModel):
    application_id: str | None = None
    tracking_code: str | None = None


class SandboxAuthorizeIn(BaseModel):
    invoice_id: uuid.UUID
    order_id: str
    payment_method: str = "UPI / Card"


class VerifyPaymentIn(BaseModel):
    invoice_id: uuid.UUID
    order_id: str
    payment_id: str
    signature: str
    application_id: str | None = None
    tracking_code: str | None = None


class AdminAppReviewIn(BaseModel):
    status: Literal["under_review", "documents_required", "approved", "rejected", "payment_pending", "payment_verified", "enrolled"]
    applying_grade: int = Field(8, ge=1, le=10)
    assigned_section: str = Field("A", max_length=10)
    fee_amount: int = Field(12000, ge=0, le=500000)
    concession_amount: int = Field(0, ge=0, le=500000)
    scholarship_waiver: bool = False
    fee_policy_note: str | None = Field(None, max_length=500)
    admin_notes: str | None = Field(None, max_length=1000)


class AdminEdAppReviewIn(BaseModel):
    status: Literal["under_review", "interview_scheduled", "selected", "rejected", "active", "inactive"]
    qualifications_verified: bool = False
    interview_at: _dt.datetime | None = None
    interview_notes: str | None = Field(None, max_length=1000)
    admin_notes: str | None = Field(None, max_length=1000)


# ---------- Public Website & Application Endpoints ----------
@router.post("/public/contact", status_code=201, dependencies=[Depends(limit("contact", 15, 3600))])
def submit_contact(body: ContactInquiryIn):
    with pool.connection() as conn:
        row = conn.execute(
            """insert into contact_inquiries (name, email, role_interest, subject, message)
               values (%s,%s,%s,%s,%s) returning id::text as id""",
            (body.name.strip(), body.email.lower(), body.role_interest, body.subject.strip(), body.message.strip()),
        ).fetchone()
    mailer.send(
        os.getenv("ADMIN_EMAILS", "admin@signteach.example").split(",")[0],
        f"SignTeach Contact: {body.subject}",
        f"From: {body.name} ({body.email})\nRole: {body.role_interest}\n\n{body.message}",
    )
    return {"ok": True, "id": row["id"]}


@router.post("/public/applicant-upload-url", status_code=201, dependencies=[Depends(limit("pub_upload", 30, 3600))])
def public_applicant_upload_url(body: PublicUploadIn):
    if body.content_type not in _PUBLIC_MEDIA:
        raise HTTPException(415, "Allowed types: PDF, PNG, JPEG, MP4, WebM")
    if body.size_bytes > 20 * 1024 * 1024:
        raise HTTPException(413, "Maximum applicant file size is 20 MB")
    fid = uuid.uuid4()
    bucket = "private-files"
    path = f"applicants/{fid}-{re.sub(r'[^A-Za-z0-9._-]', '_', body.filename)[-100:]}"
    with pool.connection() as conn:
        conn.execute(
            """insert into files (id, owner_id, kind, bucket, path, filename, content_type, size_bytes, review_status)
               values (%s, null, %s, %s, %s, %s, %s, %s, %s)""",
            (fid, body.kind, bucket, path, body.filename[:200], body.content_type, body.size_bytes,
             "pending" if body.kind == "certificate" else None),
        )
    return {"file_id": str(fid), "upload_url": storage.signed_upload(bucket, path)}


@router.post("/public/applicant-files/{fid}/confirm")
def public_applicant_file_confirm(fid: uuid.UUID):
    with pool.connection() as conn:
        f = conn.execute("select * from files where id=%s and owner_id is null", (fid,)).fetchone()
        if not f:
            raise HTTPException(404, "Applicant file not found")
        if not storage.exists(f["bucket"], f["path"]):
            raise HTTPException(409, "Upload did not arrive. Try again.")
        conn.execute("update files set uploaded=true where id=%s", (fid,))
    return {"id": str(f["id"]), "kind": f["kind"], "filename": f["filename"]}


@router.post("/public/student-admissions", status_code=201, dependencies=[Depends(limit("stu_adm", 25, 3600))])
def create_student_admission(body: PublicStudentAdmissionIn, user: dict | None = Depends(_optional_user)):
    parent_uid = user["id"] if user and user["role"] == "parent" else None
    app_code = f"APP-{_dt.datetime.now(_dt.timezone.utc).year}-{secrets.token_hex(3).upper()}"
    tracking = secrets.token_hex(4).upper()
    base_fee = DEFAULT_GRADE_FEES.get(body.applying_grade, 12000)
    status = "submitted" if body.submit_now else "draft"
    with pool.connection() as conn:
        row = conn.execute(
            """insert into admission_applications (
                 application_id, tracking_code, submitted_by_role, parent_user_id,
                 student_name, student_email, student_phone, dob, age,
                 guardian_name, guardian_phone, guardian_email, relationship,
                 address, location, previous_school, previous_education,
                 applying_grade, preferred_sign_language, accessibility_prefs,
                 supporting_doc_ids, status, fee_amount, payable_amount, payment_status
               ) values (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,'not_applicable')
               returning id::text as id, application_id, tracking_code, status, applying_grade, fee_amount""",
            (
                app_code, tracking, body.submitted_by_role, parent_uid,
                body.student_name.strip(), body.student_email.lower() if body.student_email else None,
                body.student_phone, body.dob, body.age,
                body.guardian_name, body.guardian_phone, body.guardian_email.lower() if body.guardian_email else None,
                body.relationship, body.address, body.location, body.previous_school, body.previous_education,
                body.applying_grade, body.preferred_sign_language, body.accessibility_prefs,
                body.supporting_doc_ids, status, base_fee, base_fee,
            ),
        ).fetchone()
    recipient = body.guardian_email or body.student_email
    if recipient:
        mailer.send(
            recipient,
            f"SignTeach Admission Application Received ({row['application_id']})",
            f"Student: {body.student_name}\nApplication ID: {row['application_id']}\nTracking Code: {row['tracking_code']}\n"
            f"Track status anytime at {FRONTEND_ORIGIN}/admissions\n",
        )
    return row


def _fetch_admission_with_invoice(conn, where_sql: str, params: tuple):
    app_row = conn.execute(
        f"""select id::text as id, application_id, tracking_code, submitted_by_role,
                   parent_user_id::text as parent_user_id, student_user_id::text as student_user_id,
                   student_name, student_email, student_phone, dob, age,
                   guardian_name, guardian_phone, guardian_email, relationship,
                   address, location, previous_school, previous_education,
                   applying_grade, assigned_section, preferred_sign_language, accessibility_prefs,
                   supporting_doc_ids, status, admin_notes, fee_amount, concession_amount,
                   scholarship_waiver, fee_policy_note, payable_amount, payment_status,
                   generated_login_email, credential_delivery_note, credentials_activated, created_at
            from admission_applications where {where_sql}""",
        params,
    ).fetchone()
    if not app_row:
        return None
    inv = conn.execute(
        """select id::text as id, invoice_number, base_fee, concession_amount, net_amount,
                  currency, waived, status, gateway_order_id, gateway_payment_id, verified_by,
                  receipt_number, paid_at, created_at
           from fee_invoices where application_ref = %s order by created_at desc limit 1""",
        (app_row["id"],),
    ).fetchone()
    app_row["invoice"] = inv
    doc_ids = [str(d) for d in (app_row.get("supporting_doc_ids") or [])]
    if doc_ids:
        app_row["documents"] = conn.execute(
            "select id::text as id, filename, kind from files where id::text = any(%s)",
            (doc_ids,),
        ).fetchall()
    else:
        app_row["documents"] = []
    return app_row


@router.post("/public/admissions/track")
def track_student_admission(body: TrackAdmissionIn):
    with pool.connection() as conn:
        row = _fetch_admission_with_invoice(
            conn,
            "upper(application_id) = upper(%s) and upper(tracking_code) = upper(%s)",
            (body.application_id.strip(), body.tracking_code.strip()),
        )
    if not row:
        raise HTTPException(404, "No admission application matches that Application ID and Tracking Code")
    return row


@router.post("/public/educator-applications", status_code=201, dependencies=[Depends(limit("edu_apply", 20, 3600))])
def submit_educator_application(body: PublicEducatorAppIn):
    clean = lambda xs: [x.strip() for x in xs if x.strip()]
    try:
        with pool.connection() as conn:
            row = conn.execute(
                """insert into educator_applications (
                     full_name, email, phone, dob, location, qualifications, experience_years,
                     subjects, sign_language, isl_level, spoken_languages, previous_experience,
                     certificate_file_ids, resume_file_id, intro_video_url, status
                   ) values (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,'submitted')
                   returning id::text as id, full_name, email, status, created_at""",
                (
                    body.full_name.strip(), body.email.lower(), body.phone, body.dob, body.location,
                    Jsonb(clean(body.qualifications)), body.experience_years, clean(body.subjects),
                    body.sign_language, body.isl_level, clean(body.spoken_languages),
                    body.previous_experience, body.certificate_file_ids, body.resume_file_id, body.intro_video_url,
                ),
            ).fetchone()
    except psycopg.errors.UniqueViolation:
        raise HTTPException(409, "An educator application with this email already exists. Use the status tracker below.")
    mailer.send(
        body.email.lower(),
        "SignTeach Educator Application Received",
        f"Hello {body.full_name},\n\nThank you for applying to teach at SignTeach Online School. "
        f"Our Admin Board will review your qualifications and ISL proficiency. Track status at {FRONTEND_ORIGIN}/apply-educator\n",
    )
    return row


@router.post("/public/educator-applications/track")
def track_educator_application(body: TrackEducatorIn):
    with pool.connection() as conn:
        row = conn.execute(
            """select id::text as id, educator_code, full_name, email, status, qualifications_verified,
                      interview_at, interview_notes, admin_notes, activated_at, created_at
               from educator_applications where email = %s""",
            (body.email.lower(),),
        ).fetchone()
    if not row:
        raise HTTPException(404, "No educator application found for that email")
    return row


@router.post("/public/activate-educator")
def activate_educator_account(body: ActivateEducatorIn):
    token_hash = hashlib.sha256(body.token.encode()).hexdigest()
    now = _dt.datetime.now(_dt.timezone.utc)
    with pool.connection() as conn:
        ed_app = conn.execute(
            """select id::text as id, educator_user_id::text as uid, educator_code, full_name, email, activation_expires_at
               from educator_applications
               where activation_token_hash = %s and activation_expires_at > %s""",
            (token_hash, now),
        ).fetchone()
        if not ed_app or not ed_app["uid"]:
            raise HTTPException(400, "Invalid or expired educator activation invitation.")
        conn.execute(
            """update users
               set password_hash=%s, account_active=true, must_change_password=false, password_changed_at=now()
               where id=%s""",
            (hash_password(body.new_password), ed_app["uid"]),
        )
        conn.execute(
            "update educator_profiles set recruitment_status='active' where user_id=%s",
            (ed_app["uid"],),
        )
        conn.execute(
            """update educator_applications
               set status='active', activation_token_hash=null, activated_at=now()
               where id=%s""",
            (ed_app["id"],),
        )
    return {
        "ok": True,
        "token": make_token(ed_app["uid"], "educator"),
        "role": "educator",
        "redirect": "/educator",
        "educator_code": ed_app["educator_code"],
    }


# ---------- Payment Gateway & Server-Side Verification ----------
def _authorize_invoice_access(conn, invoice_id: uuid.UUID, user: dict | None, app_code: str | None, tracking: str | None):
    inv = conn.execute(
        """select fi.*, aa.id::text as app_uuid, aa.application_id, aa.tracking_code,
                  aa.parent_user_id::text as parent_user_id, aa.student_name
           from fee_invoices fi join admission_applications aa on aa.id = fi.application_ref
           where fi.id = %s""",
        (invoice_id,),
    ).fetchone()
    if not inv:
        raise HTTPException(404, "Fee invoice not found")
    if user and (_is_admin_user(user) or (inv["parent_user_id"] and inv["parent_user_id"] == user["id"])):
        return inv
    if app_code and tracking and inv["application_id"].upper() == app_code.strip().upper() and inv["tracking_code"].upper() == tracking.strip().upper():
        return inv
    raise HTTPException(403, "Not authorized for this invoice")


@router.post("/admissions/invoices/{invoice_id}/create-order")
def create_payment_order(invoice_id: uuid.UUID, body: CreateOrderIn, user: dict | None = Depends(_optional_user)):
    with pool.connection() as conn:
        inv = _authorize_invoice_access(conn, invoice_id, user, body.application_id, body.tracking_code)
        if inv["status"] != "pending":
            raise HTTPException(409, f"Invoice cannot be paid in status '{inv['status']}'")
        order_id = f"ord_{secrets.token_hex(6)}"
        conn.execute("update fee_invoices set gateway_order_id=%s where id=%s", (order_id, invoice_id))
    return {
        "invoice_id": str(invoice_id),
        "invoice_number": inv["invoice_number"],
        "order_id": order_id,
        "amount_inr": inv["net_amount"],
        "amount_paise": inv["net_amount"] * 100,
        "currency": inv["currency"],
        "student_name": inv["student_name"],
        "gateway_mode": PAYMENT_GATEWAY_MODE,
    }


@router.post("/admissions/gateway-checkout/authorize")
def sandbox_gateway_authorize(body: SandboxAuthorizeIn):
    """Server-side sandbox gateway callback generator (simulates payment provider returning signed payment_id + signature)."""
    if PAYMENT_GATEWAY_MODE != "sandbox":
        raise HTTPException(403, "Use configured external payment gateway checkout")
    with pool.connection() as conn:
        inv = conn.execute(
            "select id, net_amount, gateway_order_id, status from fee_invoices where id=%s",
            (body.invoice_id,),
        ).fetchone()
        if not inv or inv["gateway_order_id"] != body.order_id or inv["status"] != "pending":
            raise HTTPException(400, "Invalid or stale payment order")
        payment_id = f"pay_{secrets.token_hex(6)}"
        sig = _sign_gateway(body.order_id, payment_id, inv["net_amount"])
    return {
        "order_id": body.order_id,
        "payment_id": payment_id,
        "signature": sig,
        "payment_method": body.payment_method,
    }


@router.post("/admissions/payments/verify")
def verify_gateway_payment(body: VerifyPaymentIn, user: dict | None = Depends(_optional_user)):
    with pool.connection() as conn:
        inv = _authorize_invoice_access(conn, body.invoice_id, user, body.application_id, body.tracking_code)
        if inv["status"] != "pending":
            raise HTTPException(409, "Invoice has already been settled")
        if inv["gateway_order_id"] != body.order_id:
            raise HTTPException(400, "Order ID mismatch")
        expected_sig = _sign_gateway(body.order_id, body.payment_id, inv["net_amount"])
        if not hmac.compare_digest(expected_sig, body.signature):
            raise HTTPException(400, "Invalid payment gateway signature — payment rejected")
        receipt = f"RCPT-{_dt.datetime.now(_dt.timezone.utc).year}-{secrets.token_hex(3).upper()}"
        conn.execute(
            """update fee_invoices
               set status='paid_verified', gateway_payment_id=%s, gateway_signature=%s,
                   verified_by='gateway_hmac', receipt_number=%s, paid_at=now()
               where id=%s""",
            (body.payment_id, body.signature, receipt, body.invoice_id),
        )
        conn.execute(
            """update admission_applications
               set payment_status='verified', status='payment_verified', updated_at=now()
               where id=%s""",
            (inv["app_uuid"],),
        )
    return {"ok": True, "status": "paid_verified", "receipt_number": receipt}


@router.get("/admissions/invoices/{invoice_id}/receipt")
def get_receipt(invoice_id: uuid.UUID, app_id: str | None = None, tracking: str | None = None, user: dict | None = Depends(_optional_user)):
    with pool.connection() as conn:
        inv = _authorize_invoice_access(conn, invoice_id, user, app_id, tracking)
    if inv["status"] not in ("paid_verified", "waived"):
        raise HTTPException(409, "Receipt is issued only after verified payment or waiver")
    return {
        "invoice_number": inv["invoice_number"],
        "receipt_number": inv["receipt_number"] or f"WAIV-{inv['invoice_number']}",
        "student_name": inv["student_name"],
        "application_id": inv["application_id"],
        "base_fee": inv["base_fee"],
        "concession_amount": inv["concession_amount"],
        "net_amount": inv["net_amount"],
        "currency": inv["currency"],
        "status": inv["status"],
        "verified_by": inv["verified_by"],
        "gateway_payment_id": inv["gateway_payment_id"],
        "paid_at": inv["paid_at"],
    }


# ---------- Parent / Guardian Portal Endpoints ----------
@router.get("/parent/portal")
def parent_portal(user: dict = Depends(require_role("parent"))):
    uid = user["id"]
    with pool.connection() as conn:
        prof = conn.execute(
            """select u.id::text as id, u.full_name, u.email, u.phone, u.location,
                      p.relationship, p.address
               from users u left join parent_profiles p on p.user_id = u.id
               where u.id = %s""",
            (uid,),
        ).fetchone()
        app_ids = conn.execute(
            "select id from admission_applications where parent_user_id=%s order by created_at desc",
            (uid,),
        ).fetchall()
        applications = [_fetch_admission_with_invoice(conn, "id = %s", (r["id"],)) for r in app_ids]

        children = []
        for app in applications:
            suid = app.get("student_user_id")
            if not suid:
                continue
            sp = conn.execute(
                """select u.id::text as id, u.full_name, u.email, u.must_change_password,
                          sp.applying_grade, sp.section, sp.admission_status, sp.preferred_sign_language
                   from users u join student_profiles sp on sp.user_id = u.id
                   where u.id = %s""",
                (suid,),
            ).fetchone()
            if not sp:
                continue
            grade, section = sp["applying_grade"] or 8, sp["section"] or "A"
            courses = conn.execute(
                """select c.id::text as id, c.grade, c.section, c.subject, c.title, u.full_name as teacher_name
                   from courses c left join users u on u.id = c.teacher_id
                   where c.is_published = true and c.grade = %s and c.section = %s order by c.subject""",
                (grade, section),
            ).fetchall()
            att = conn.execute(
                """select att.session_date, att.status, c.subject
                   from attendance att join courses c on c.id = att.course_id
                   where att.student_id = %s order by att.session_date desc limit 20""",
                (suid,),
            ).fetchall()
            att_pct = round(100 * sum(1 for a in att if a["status"] in ("present", "late")) / len(att)) if att else 100
            exams = conn.execute(
                """select ex.title, c.subject, es.total_marks, es.max_marks, es.teacher_remarks
                   from exam_submissions es
                   join exams ex on ex.id = es.exam_id
                   join courses c on c.id = ex.course_id
                   where es.student_id = %s and ex.results_published = true
                   order by es.submitted_at desc""",
                (suid,),
            ).fetchall()
            assigns = conn.execute(
                """select a.title, c.subject, sub.status, sub.marks, a.max_marks, sub.feedback
                   from assignment_submissions sub
                   join assignments a on a.id = sub.assignment_id
                   join courses c on c.id = a.course_id
                   where sub.student_id = %s order by sub.submitted_at desc""",
                (suid,),
            ).fetchall()
            certs = conn.execute(
                """select cert.cert_code, cert.status, co.title as course_title
                   from certificates cert join courses co on co.id = cert.course_id
                   where cert.student_id = %s""",
                (suid,),
            ).fetchall()
            children.append({
                "application_id": app["application_id"],
                "student": sp,
                "credential_delivery_note": app.get("credential_delivery_note"),
                "generated_login_email": app.get("generated_login_email"),
                "attendance_pct": att_pct,
                "attendance": att,
                "courses": courses,
                "exams": exams,
                "assignments": assigns,
                "certificates": certs,
            })

        announcements = conn.execute(
            "select id::text as id, title, body, created_at from announcements where target_role in ('all','student') order by created_at desc limit 10"
        ).fetchall()

    return {
        "profile": prof,
        "applications": applications,
        "children": children,
        "announcements": announcements,
    }


# ---------- Admin Admission, Fee, Payment, Credential & Educator Appointment ----------
@router.get("/admin/admissions-workflow")
def admin_admissions_workflow(_: dict = Depends(_require_admin)):
    with pool.connection() as conn:
        app_ids = conn.execute("select id from admission_applications order by created_at desc").fetchall()
        admission_apps = [_fetch_admission_with_invoice(conn, "id = %s", (r["id"],)) for r in app_ids]

        educator_apps = conn.execute(
            """select id::text as id, educator_code, educator_user_id::text as educator_user_id,
                      full_name, email, phone, dob, location, qualifications, experience_years,
                      subjects, sign_language, isl_level, spoken_languages, previous_experience,
                      certificate_file_ids, resume_file_id::text as resume_file_id, intro_video_url,
                      status, qualifications_verified, interview_at, interview_notes, admin_notes,
                      activated_at, created_at
               from educator_applications order by created_at desc"""
        ).fetchall()
        for ed in educator_apps:
            cids = [str(x) for x in (ed.get("certificate_file_ids") or [])]
            if ed.get("resume_file_id"):
                cids.append(ed["resume_file_id"])
            if cids:
                ed["files"] = conn.execute(
                    "select id::text as id, kind, filename, review_status from files where id::text = any(%s)",
                    (cids,),
                ).fetchall()
            else:
                ed["files"] = []

        inquiries = conn.execute(
            "select id::text as id, name, email, role_interest, subject, message, created_at from contact_inquiries order by created_at desc limit 30"
        ).fetchall()

    return {
        "admission_applications": admission_apps,
        "educator_applications": educator_apps,
        "inquiries": inquiries,
    }


@router.patch("/admin/admission-applications/{app_id}/review")
def admin_review_admission_app(app_id: uuid.UUID, body: AdminAppReviewIn, _: dict = Depends(_require_admin)):
    payable = 0 if body.scholarship_waiver else max(0, body.fee_amount - body.concession_amount)
    with pool.connection() as conn:
        app_row = conn.execute("select * from admission_applications where id=%s", (app_id,)).fetchone()
        if not app_row:
            raise HTTPException(404, "Admission application not found")

        new_status = body.status
        pay_status = app_row["payment_status"]
        if body.status in ("approved", "payment_pending", "payment_verified"):
            if body.scholarship_waiver or payable == 0:
                pay_status = "waived"
                new_status = "payment_verified"
            else:
                pay_status = "pending"
                if body.status == "approved":
                    new_status = "payment_pending"

        conn.execute(
            """update admission_applications
               set status=%s, applying_grade=%s, assigned_section=%s,
                   fee_amount=%s, concession_amount=%s, scholarship_waiver=%s,
                   fee_policy_note=%s, payable_amount=%s, payment_status=%s, admin_notes=%s, updated_at=now()
               where id=%s""",
            (
                new_status, body.applying_grade, body.assigned_section.strip() or "A",
                body.fee_amount, body.concession_amount, body.scholarship_waiver,
                body.fee_policy_note, payable, pay_status, body.admin_notes, app_id,
            ),
        )

        # Create or update fee invoice upon approval
        if body.status in ("approved", "payment_pending", "payment_verified"):
            existing = conn.execute("select id from fee_invoices where application_ref=%s order by created_at desc limit 1", (app_id,)).fetchone()
            inv_status = "waived" if (body.scholarship_waiver or payable == 0) else "pending"
            verified_by = "scholarship_waiver" if inv_status == "waived" else None
            receipt = f"WAIV-{_dt.datetime.now(_dt.timezone.utc).year}-{secrets.token_hex(2).upper()}" if inv_status == "waived" else None
            if existing:
                conn.execute(
                    """update fee_invoices
                       set base_fee=%s, concession_amount=%s, net_amount=%s, waived=%s, status=%s,
                           verified_by=coalesce(%s, verified_by), receipt_number=coalesce(%s, receipt_number)
                       where id=%s and status <> 'paid_verified'""",
                    (body.fee_amount, body.concession_amount, payable, body.scholarship_waiver, inv_status, verified_by, receipt, existing["id"]),
                )
            else:
                inv_num = f"INV-{_dt.datetime.now(_dt.timezone.utc).year}-{secrets.token_hex(3).upper()}"
                conn.execute(
                    """insert into fee_invoices (invoice_number, application_ref, base_fee, concession_amount, net_amount, waived, status, verified_by, receipt_number, paid_at)
                       values (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)""",
                    (inv_num, app_id, body.fee_amount, body.concession_amount, payable,
                     body.scholarship_waiver, inv_status, verified_by, receipt,
                     _dt.datetime.now(_dt.timezone.utc) if inv_status == "waived" else None),
                )
    return {"ok": True, "status": new_status, "payable_amount": payable, "payment_status": pay_status}


@router.post("/admin/admission-applications/{app_id}/verify-payment")
def admin_verify_payment_manual(app_id: uuid.UUID, _: dict = Depends(_require_admin)):
    with pool.connection() as conn:
        inv = conn.execute("select id from fee_invoices where application_ref=%s order by created_at desc limit 1", (app_id,)).fetchone()
        if not inv:
            raise HTTPException(404, "No fee invoice found for this application")
        receipt = f"RCPT-{_dt.datetime.now(_dt.timezone.utc).year}-{secrets.token_hex(3).upper()}"
        conn.execute(
            """update fee_invoices
               set status='paid_verified', verified_by='admin_manual', receipt_number=coalesce(receipt_number, %s), paid_at=coalesce(paid_at, now())
               where id=%s""",
            (receipt, inv["id"]),
        )
        conn.execute(
            "update admission_applications set payment_status='verified', status='payment_verified', updated_at=now() where id=%s",
            (app_id,),
        )
    return {"ok": True, "receipt_number": receipt}


@router.post("/admin/admission-applications/{app_id}/activate")
def admin_activate_student_enrollment(app_id: uuid.UUID, _: dict = Depends(_require_admin)):
    with pool.connection() as conn:
        app_row = conn.execute("select * from admission_applications where id=%s", (app_id,)).fetchone()
        if not app_row:
            raise HTTPException(404, "Application not found")
        if app_row["payment_status"] not in ("verified", "waived") and not app_row["scholarship_waiver"]:
            raise HTTPException(409, "Payment verification or scholarship fee waiver is required before enrollment and credential activation.")
        if app_row["credentials_activated"] and app_row["student_user_id"]:
            return {"ok": True, "login_email": app_row["generated_login_email"], "already_active": True}

        candidate_email = (app_row["student_email"] or "").strip().lower()
        if not candidate_email or conn.execute("select 1 from users where email=%s", (candidate_email,)).fetchone():
            candidate_email = f"{app_row['application_id'].lower()}@student.signteach.edu"
        temp_pw = f"ST@{secrets.token_hex(4)}"
        u = conn.execute(
            """insert into users (full_name, email, password_hash, role, location, phone, must_change_password, account_active)
               values (%s,%s,%s,'student'::user_role,%s,%s,true,true)
               returning id::text as id""",
            (app_row["student_name"], candidate_email, hash_password(temp_pw), app_row["location"], app_row["student_phone"]),
        ).fetchone()
        conn.execute(
            """insert into student_profiles (
                 user_id, application_id, dob, age, parent_consent, parent_name, parent_contact,
                 address, previous_school, previous_education, applying_grade, section,
                 preferred_sign_language, accessibility_prefs, admission_status, admission_notes
               ) values (%s,%s,%s,%s,true,%s,%s,%s,%s,%s,%s,%s,%s,%s,'enrolled',%s)""",
            (
                u["id"], app_row["application_id"], app_row["dob"], app_row["age"],
                app_row["guardian_name"], app_row["guardian_phone"] or app_row["guardian_email"],
                app_row["address"], app_row["previous_school"], app_row["previous_education"],
                app_row["applying_grade"], app_row["assigned_section"],
                app_row["preferred_sign_language"], app_row["accessibility_prefs"],
                app_row["admin_notes"] or "Approved, verified & enrolled.",
            ),
        )
        delivery_note = f"Login Email: {candidate_email} | Temporary Password: {temp_pw} (Password change required on first login)"
        conn.execute(
            """update admission_applications
               set student_user_id=%s, status='enrolled', credentials_activated=true,
                   generated_login_email=%s, credential_delivery_note=%s, updated_at=now()
               where id=%s""",
            (u["id"], candidate_email, delivery_note, app_id),
        )
    notify_to = app_row["guardian_email"] or app_row["student_email"] or candidate_email
    mailer.send(
        notify_to,
        f"SignTeach Student Credentials Activated ({app_row['application_id']})",
        f"Congratulations {app_row['student_name']}! Your SignTeach enrollment is complete.\n"
        f"Login URL: {FRONTEND_ORIGIN}/login\nUsername/Email: {candidate_email}\nTemporary Password: {temp_pw}\n"
        f"You will be required to set a new password upon your first login.\n",
    )
    return {
        "ok": True,
        "student_user_id": u["id"],
        "login_email": candidate_email,
        "temporary_password": temp_pw,
        "delivered_to": notify_to,
    }


@router.patch("/admin/educator-applications/{app_id}/review")
def admin_review_educator_app(app_id: uuid.UUID, body: AdminEdAppReviewIn, _: dict = Depends(_require_admin)):
    with pool.connection() as conn:
        cur = conn.execute(
            """update educator_applications
               set status=%s, qualifications_verified=%s, interview_at=%s, interview_notes=%s,
                   admin_notes=%s, updated_at=now()
               where id=%s""",
            (body.status, body.qualifications_verified, body.interview_at, body.interview_notes, body.admin_notes, app_id),
        )
        if cur.rowcount == 0:
            raise HTTPException(404, "Educator application not found")
        if body.qualifications_verified:
            app_row = conn.execute("select certificate_file_ids from educator_applications where id=%s", (app_id,)).fetchone()
            for fid in (app_row.get("certificate_file_ids") or []):
                conn.execute("update files set review_status='verified' where id=%s", (fid,))
    return {"ok": True, "status": body.status}


@router.post("/admin/educator-applications/{app_id}/appoint")
def admin_appoint_educator_app(app_id: uuid.UUID, _: dict = Depends(_require_admin)):
    with pool.connection() as conn:
        ed = conn.execute("select * from educator_applications where id=%s", (app_id,)).fetchone()
        if not ed:
            raise HTTPException(404, "Educator application not found")
        if ed["status"] == "rejected":
            raise HTTPException(409, "Rejected applications cannot be appointed")

        ed_code = ed["educator_code"] or f"EDU-{_dt.datetime.now(_dt.timezone.utc).year}-{secrets.token_hex(2).upper()}"
        uid = str(ed["educator_user_id"]) if ed["educator_user_id"] else None
        if not uid:
            existing_user = conn.execute("select id::text as id from users where email=%s", (ed["email"],)).fetchone()
            if existing_user:
                uid = existing_user["id"]
                conn.execute("update users set role='educator'::user_role, must_change_password=true where id=%s", (uid,))
            else:
                uid = conn.execute(
                    """insert into users (full_name, email, password_hash, role, location, phone, must_change_password, account_active)
                       values (%s,%s,%s,'educator'::user_role,%s,%s,true,false)
                       returning id::text as id""",
                    (ed["full_name"], ed["email"], hash_password(secrets.token_urlsafe(24)), ed["location"], ed["phone"]),
                ).fetchone()["id"]
            conn.execute(
                """insert into educator_profiles (
                     user_id, dob, qualifications, experience_years, subjects, sign_language,
                     isl_level, spoken_languages, previous_experience, intro_video_url,
                     school_approved, recruitment_status, verification
                   ) values (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,true,'appointed','verified'::verify_status)
                   on conflict (user_id) do update
                   set school_approved=true, recruitment_status='appointed', verification='verified'::verify_status""",
                (
                    uid, ed["dob"], Jsonb(ed["qualifications"] or []), ed["experience_years"],
                    ed["subjects"], ed["sign_language"], ed["isl_level"], ed["spoken_languages"],
                    ed["previous_experience"], ed["intro_video_url"],
                ),
            )
            # Transfer uploaded certificate/resume ownership to newly created educator user
            for fid in [*(ed.get("certificate_file_ids") or []), *([ed["resume_file_id"]] if ed.get("resume_file_id") else [])]:
                conn.execute("update files set owner_id=%s where id=%s and owner_id is null", (uid, fid))

        tx_hash = None
        try:
            tx_hash = chain.approve_teacher(uid, True).get("txHash")
        except HTTPException:
            pass
        if tx_hash:
            conn.execute("update educator_profiles set onchain_tx_hash=%s where user_id=%s", (tx_hash, uid))

        raw_token = secrets.token_urlsafe(24)
        token_hash = hashlib.sha256(raw_token.encode()).hexdigest()
        expires = _dt.datetime.now(_dt.timezone.utc) + _dt.timedelta(days=7)
        conn.execute(
            """update educator_applications
               set educator_code=%s, educator_user_id=%s, status='appointed',
                   qualifications_verified=true, activation_token_hash=%s,
                   activation_expires_at=%s, updated_at=now()
               where id=%s""",
            (ed_code, uid, token_hash, expires, app_id),
        )
    activation_link = f"{FRONTEND_ORIGIN}/activate-educator?token={raw_token}"
    mailer.send(
        ed["email"],
        f"Appointment Confirmed – Activate Your SignTeach Educator Account ({ed_code})",
        f"Congratulations {ed['full_name']}!\n\nYou have been appointed to SignTeach Faculty (Educator ID: {ed_code}).\n"
        f"Set your password and activate your account here (valid 7 days):\n{activation_link}\n",
    )
    return {
        "ok": True,
        "educator_code": ed_code,
        "educator_user_id": uid,
        "activation_link": activation_link,
        "activation_token": raw_token,
        "tx_hash": tx_hash,
    }
