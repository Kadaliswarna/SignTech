import logging
import os
import smtplib
from email.message import EmailMessage

log = logging.getLogger("signteach.mail")


def send(to: str, subject: str, body: str) -> None:
    """Best-effort email. Never raises, so a mail problem cannot break the request that triggered it."""
    host = os.getenv("SMTP_HOST", "")
    if not host:
        if os.getenv("APP_ENV") == "dev":
            log.warning("DEV MAIL to=%s subject=%s\n%s", to, subject, body)  # dev only: may contain reset links
        else:
            log.info("Email not sent (SMTP not configured): %s", subject)
        return
    msg = EmailMessage()
    msg["From"], msg["To"], msg["Subject"] = os.getenv("MAIL_FROM", "SignTeach <no-reply@example.com>"), to, subject
    msg.set_content(body)
    try:
        with smtplib.SMTP(host, int(os.getenv("SMTP_PORT", "587")), timeout=15) as s:
            s.starttls()
            if os.getenv("SMTP_USER"):
                s.login(os.environ["SMTP_USER"], os.getenv("SMTP_PASSWORD", ""))
            s.send_message(msg)
    except Exception:
        log.exception("Email delivery failed")
