import time
from collections import defaultdict, deque

from fastapi import HTTPException, Request

# In-memory sliding window per (name, client IP). Fine for one process; use Redis when you scale out.
# Behind a proxy, run uvicorn with --proxy-headers so request.client is the real visitor IP.
_hits: dict[tuple, deque] = defaultdict(deque)


def limit(name: str, max_calls: int, per_seconds: int):
    def dep(request: Request) -> None:
        now = time.monotonic()
        if len(_hits) > 20000:  # drop stale keys so memory cannot grow without bound
            for k in [k for k, q in _hits.items() if not q or now - q[-1] > 3600]:
                _hits.pop(k, None)
        q = _hits[(name, request.client.host if request.client else "?")]
        while q and now - q[0] > per_seconds:
            q.popleft()
        if len(q) >= max_calls:
            raise HTTPException(429, "Too many attempts. Please wait a moment and try again.",
                                headers={"Retry-After": str(per_seconds)})
        q.append(now)
    return dep
