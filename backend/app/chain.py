import hashlib
import os
import httpx
from fastapi import HTTPException

BRIDGE_URL = os.getenv("CHAIN_BRIDGE_URL", "http://127.0.0.1:8546").rstrip("/")


def key_hash(prefix: str, value: str) -> str:
    """Deterministic anonymized bytes32 hex key (no PII stored on-chain)."""
    return "0x" + hashlib.sha256(f"{prefix}:{value}".encode()).hexdigest()


def _call(method: str, path: str, **kw) -> dict:
    try:
        r = httpx.request(method, f"{BRIDGE_URL}{path}", timeout=15, **kw)
    except httpx.HTTPError:
        raise HTTPException(503, "Blockchain node/bridge is not running (start Hardhat node and bridge.js)")
    data = r.json() if r.content else {}
    if r.status_code >= 400:
        raise HTTPException(r.status_code, data.get("error") or data.get("detail") or "Blockchain call failed")
    return data


def health() -> dict:
    try:
        return _call("GET", "/health")
    except HTTPException as e:
        return {"connected": False, "error": e.detail}


def approve_teacher(teacher_id: str, approved: bool = True) -> dict:
    return _call("POST", "/teacher/approve", json={"teacherKey": key_hash("teacher", teacher_id), "approved": approved})


def issue_certificate(cert_hash: str, course_id: str) -> dict:
    return _call("POST", "/cert/issue", json={"certHash": cert_hash, "courseKey": key_hash("course", course_id)})


def revoke_certificate(cert_hash: str) -> dict:
    return _call("POST", "/cert/revoke", json={"certHash": cert_hash})


def verify_certificate(cert_hash: str) -> dict:
    try:
        return _call("GET", f"/cert/verify/{cert_hash}")
    except HTTPException as e:
        return {"connected": False, "error": e.detail}


def escrow_status() -> dict:
    try:
        return _call("GET", "/escrow/status")
    except HTTPException as e:
        return {"connected": False, "error": e.detail}


def fund_pool(amount_eth: str) -> dict:
    return _call("POST", "/escrow/fund", json={"amountEth": amount_eth})


def release_scholarship(student_id: str, recipient: str | None = None, amount_eth: str = "0.1") -> dict:
    return _call(
        "POST",
        "/escrow/release",
        json={"studentKey": key_hash("student", student_id), "recipient": recipient, "amountEth": amount_eth},
    )
