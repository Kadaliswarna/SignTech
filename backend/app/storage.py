import hashlib
import hmac
import os
import time
from pathlib import Path
from urllib.parse import urlencode
import httpx
from fastapi import HTTPException

SUPABASE_URL = os.getenv("SUPABASE_URL", "").rstrip("/")
_KEY = os.getenv("SUPABASE_SERVICE_KEY", "")
_H = {"Authorization": f"Bearer {_KEY}", "apikey": _KEY}

BACKEND_PUBLIC_URL = (
    os.getenv("BACKEND_PUBLIC_URL")
    or os.getenv("RENDER_EXTERNAL_URL")
    or (f"https://{os.getenv('RAILWAY_PUBLIC_DOMAIN')}" if os.getenv("RAILWAY_PUBLIC_DOMAIN") else "http://localhost:8005")
).rstrip("/")
UPLOAD_ROOT = Path(__file__).resolve().parent.parent / "uploads"


def is_supabase_configured() -> bool:
    return bool(SUPABASE_URL and _KEY and "YOUR_REF" not in SUPABASE_URL and "your-service-role-key" not in _KEY)


def _secret() -> bytes:
    return os.environ["JWT_SECRET"].encode()


def _sign(payload: str) -> str:
    return hmac.new(_secret(), payload.encode(), hashlib.sha256).hexdigest()


def verify_sig(payload: str, sig: str) -> bool:
    return hmac.compare_digest(_sign(payload), sig)


def local_file_path(bucket: str, rel_path: str) -> Path:
    if bucket not in ("avatars", "private-files"):
        raise HTTPException(400, "Invalid storage bucket")
    base = (UPLOAD_ROOT / bucket).resolve()
    target = (base / rel_path).resolve()
    if target != base and base not in target.parents:
        raise HTTPException(400, "Invalid file path")
    return target


def _call(method: str, path: str, **kw) -> httpx.Response:
    if not is_supabase_configured():
        raise HTTPException(503, "File storage is not configured")
    try:
        return httpx.request(method, f"{SUPABASE_URL}/storage/v1{path}", headers=_H, timeout=20, **kw)
    except httpx.HTTPError:
        raise HTTPException(502, "Storage service unreachable")


def _full(url: str) -> str:
    return url if url.startswith("http") else f"{SUPABASE_URL}/storage/v1{url}"


def signed_upload(bucket: str, path: str) -> str:
    if not is_supabase_configured():
        exp = int(time.time()) + 600
        sig = _sign(f"up:{bucket}:{path}:{exp}")
        qs = urlencode({"bucket": bucket, "path": path, "exp": exp, "sig": sig})
        return f"{BACKEND_PUBLIC_URL}/files/local-upload?{qs}"
    r = _call("POST", f"/object/upload/sign/{bucket}/{path}")
    if r.status_code >= 400:
        raise HTTPException(502, "Could not prepare the upload")
    return _full(r.json()["url"])


def exists(bucket: str, path: str) -> bool:
    if not is_supabase_configured():
        return local_file_path(bucket, path).is_file()
    return _call("GET", f"/object/info/{bucket}/{path}").status_code == 200


def signed_download(bucket: str, path: str, expires: int = 3600) -> str:
    if not is_supabase_configured():
        exp = int(time.time()) + expires
        sig = _sign(f"dl:{bucket}:{path}:{exp}")
        qs = urlencode({"bucket": bucket, "path": path, "exp": exp, "sig": sig})
        return f"{BACKEND_PUBLIC_URL}/files/local-download?{qs}"
    r = _call("POST", f"/object/sign/{bucket}/{path}", json={"expiresIn": expires})
    if r.status_code >= 400:
        raise HTTPException(502, "Could not create a download link")
    d = r.json()
    return _full(d.get("signedURL") or d["signedUrl"])


def remove(bucket: str, path: str) -> None:
    if not is_supabase_configured():
        p = local_file_path(bucket, path)
        if p.is_file():
            p.unlink()
        return
    _call("DELETE", f"/object/{bucket}", json={"prefixes": [path]})


def public_url(bucket: str, path: str) -> str:
    if not is_supabase_configured():
        qs = urlencode({"bucket": bucket, "path": path})
        return f"{BACKEND_PUBLIC_URL}/files/local-public?{qs}"
    return f"{SUPABASE_URL}/storage/v1/object/public/{bucket}/{path}"
