import time
from collections import defaultdict, deque
from typing import Deque, Dict, Tuple
from fastapi import Request, Response
from fastapi.responses import JSONResponse
from starlette.middleware.base import BaseHTTPMiddleware


class SecurityHeadersMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next) -> Response:
        response = await call_next(request)
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        response.headers["Permissions-Policy"] = "geolocation=(self), camera=(), microphone=()"
        response.headers["X-XSS-Protection"] = "1; mode=block"
        return response


class RateLimitMiddleware(BaseHTTPMiddleware):
    def __init__(self, app, default_limit: int = 120, window_sec: int = 60):
        super().__init__(app)
        self.default_limit = default_limit
        self.window_sec = window_sec
        self._buckets: Dict[Tuple[str, str], Deque[float]] = defaultdict(deque)

    def _limit_for_path(self, path: str) -> int:
        if path.startswith("/api/v1/auth/login") or path.startswith("/api/v1/auth/register"):
            return 20
        if path.startswith("/api/v1/citizen/sos"):
            return 15
        if path.startswith("/api/v1/location/"):
            return 90
        return self.default_limit

    async def dispatch(self, request: Request, call_next) -> Response:
        if request.url.path in ("/", "/health", "/docs", "/openapi.json"):
            return await call_next(request)

        client_ip = request.client.host if request.client else "unknown"
        limit = self._limit_for_path(request.url.path)
        bucket_key = (client_ip, request.url.path.split("/")[3] if len(request.url.path.split("/")) > 3 else "root")
        now = time.monotonic()

        q = self._buckets[bucket_key]
        while q and (now - q[0]) > self.window_sec:
            q.popleft()

        if len(q) >= limit:
            return JSONResponse(
                status_code=429,
                content={"detail": "Rate limit exceeded. Please retry shortly."},
                headers={"Retry-After": str(self.window_sec)},
            )

        q.append(now)
        return await call_next(request)
