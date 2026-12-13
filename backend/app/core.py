import os
import datetime as dt
import bcrypt
import jwt
from dotenv import load_dotenv
from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from psycopg.rows import dict_row
from psycopg_pool import ConnectionPool

load_dotenv()
JWT_SECRET = os.environ["JWT_SECRET"]
JWT_EXPIRE_MINUTES = int(os.getenv("JWT_EXPIRE_MINUTES", "720"))
JWT_REMEMBER_MINUTES = int(os.getenv("JWT_REMEMBER_MINUTES", "10080"))  # 7 days
_default_origin = (
    os.getenv("RENDER_EXTERNAL_URL")
    or (f"https://{os.getenv('RAILWAY_PUBLIC_DOMAIN')}" if os.getenv("RAILWAY_PUBLIC_DOMAIN") else "http://localhost:5173")
)
FRONTEND_ORIGIN = os.getenv("FRONTEND_ORIGIN") or _default_origin

pool = ConnectionPool(
    os.environ["DATABASE_URL"],
    kwargs={"row_factory": dict_row, "prepare_threshold": None},
    open=False,
)
bearer = HTTPBearer(auto_error=False)


def hash_password(pw: str) -> str:
    return bcrypt.hashpw(pw.encode(), bcrypt.gensalt()).decode()


def verify_password(pw: str, hashed: str) -> bool:
    return bcrypt.checkpw(pw.encode(), hashed.encode())


def make_token(user_id: str, role: str, remember_me: bool = False) -> str:
    now = dt.datetime.now(dt.timezone.utc)
    mins = max(JWT_EXPIRE_MINUTES, JWT_REMEMBER_MINUTES) if remember_me else JWT_EXPIRE_MINUTES
    exp = now + dt.timedelta(minutes=mins)
    return jwt.encode(
        {"sub": user_id, "role": role, "iat": int(now.timestamp()), "exp": exp},
        JWT_SECRET,
        algorithm="HS256",
    )


def _token_stale(iat: int | float | None, changed_at: dt.datetime | None) -> bool:
    if not changed_at or iat is None:
        return False
    ts = changed_at.replace(tzinfo=dt.timezone.utc).timestamp() if changed_at.tzinfo is None else changed_at.timestamp()
    return float(iat) < ts - 1


def current_user(creds: HTTPAuthorizationCredentials | None = Depends(bearer)) -> dict:
    if not creds:
        raise HTTPException(401, "Not authenticated")
    try:
        data = jwt.decode(creds.credentials, JWT_SECRET, algorithms=["HS256"])
    except jwt.PyJWTError:
        raise HTTPException(401, "Invalid or expired token")
    with pool.connection() as conn:
        user = conn.execute(
            """select id, full_name, email, role, location, phone, avatar_url, is_demo,
                      must_change_password, account_active, password_changed_at
               from users where id=%s""",
            (data["sub"],),
        ).fetchone()
    if not user:
        raise HTTPException(401, "User no longer exists")
    if not user.get("account_active", True):
        raise HTTPException(403, "Account is pending activation")
    if _token_stale(data.get("iat"), user.pop("password_changed_at", None)):
        raise HTTPException(401, "Session expired after password reset. Please log in again.")
    user["id"] = str(user["id"])
    return user


def require_role(*roles: str):
    """Usage: Depends(require_role('educator'))"""
    def checker(user: dict = Depends(current_user)) -> dict:
        if user["role"] not in roles:
            raise HTTPException(403, "You do not have access to this resource")
        return user
    return checker


def user_from_token(token: str) -> dict | None:
    """Like current_user, but for places without an Authorization header (WebSocket)."""
    try:
        data = jwt.decode(token, JWT_SECRET, algorithms=["HS256"])
    except jwt.PyJWTError:
        return None
    with pool.connection() as conn:
        user = conn.execute(
            "select id, full_name, role, password_changed_at from users where id=%s",
            (data["sub"],),
        ).fetchone()
    if not user or _token_stale(data.get("iat"), user.pop("password_changed_at", None)):
        return None
    user["id"] = str(user["id"])
    return user
