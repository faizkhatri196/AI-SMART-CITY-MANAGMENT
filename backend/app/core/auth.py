import hashlib
import hmac
import json
import secrets
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, Iterable, Optional

import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.config import settings
from app.db.database import get_db
from app.db.models import AuditLog, User, UserSession

ROLES = (
    "CITIZEN",
    "HOSPITAL",
    "POLICE",
    "FIRE_DEPARTMENT",
    "AMBULANCE_EMS",
    "CITY_OPERATOR",
    "ADMIN",
)

OPERATOR_ROLES = (
    "HOSPITAL",
    "POLICE",
    "FIRE_DEPARTMENT",
    "AMBULANCE_EMS",
    "CITY_OPERATOR",
    "ADMIN",
)

ADMIN_ROLES = ("ADMIN",)
DISPATCH_ROLES = ("CITY_OPERATOR", "ADMIN", "POLICE", "FIRE_DEPARTMENT", "AMBULANCE_EMS", "HOSPITAL")

bearer_scheme = HTTPBearer(auto_error=False)


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, 310_000)
    return f"pbkdf2_sha256$310000${salt.hex()}${dk.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    try:
        scheme, iter_str, salt_hex, hash_hex = stored_hash.split("$", 3)
        if scheme != "pbkdf2_sha256":
            return False
        iterations = int(iter_str)
        salt = bytes.fromhex(salt_hex)
        expected = bytes.fromhex(hash_hex)
        dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, iterations)
        return hmac.compare_digest(dk, expected)
    except Exception:
        return False


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def create_access_token(user: User) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": user.id,
        "email": user.email,
        "role": user.role,
        "name": user.full_name,
        "type": "access",
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)).timestamp()),
        "jti": str(uuid.uuid4()),
    }
    return jwt.encode(payload, settings.JWT_SECRET_KEY, algorithm=settings.JWT_ALGORITHM)


def create_refresh_token(user: User, session_id: str) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": user.id,
        "sid": session_id,
        "type": "refresh",
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(days=settings.REFRESH_TOKEN_EXPIRE_DAYS)).timestamp()),
        "jti": str(uuid.uuid4()),
    }
    return jwt.encode(payload, settings.JWT_SECRET_KEY, algorithm=settings.JWT_ALGORITHM)


def decode_token(token: str, expected_type: str = "access") -> Dict[str, Any]:
    try:
        payload = jwt.decode(token, settings.JWT_SECRET_KEY, algorithms=[settings.JWT_ALGORITHM])
    except jwt.ExpiredSignatureError:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Token expired")
    except jwt.InvalidTokenError:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token")

    if payload.get("type") != expected_type:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token type")
    return payload


def record_audit(
    db: Session,
    action: str,
    resource: str,
    user: Optional[User] = None,
    ip_address: Optional[str] = None,
    status_code: int = 200,
    details: Optional[Dict[str, Any]] = None,
) -> None:
    entry = AuditLog(
        user_id=user.id if user else None,
        user_email=user.email if user else None,
        role=user.role if user else None,
        action=action,
        resource=resource,
        ip_address=ip_address,
        status_code=status_code,
        details_json=json.dumps(details) if details else None,
    )
    db.add(entry)
    db.commit()


def get_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    if not credentials or not credentials.credentials:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Authentication required")

    payload = decode_token(credentials.credentials, expected_type="access")
    user_id = payload.get("sub")
    if not user_id:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token subject")

    user = db.execute(select(User).where(User.id == user_id)).scalar_one_or_none()
    if not user or not user.is_active:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User inactive or not found")
    return user


def require_roles(allowed_roles: Iterable[str]):
    allowed = set(allowed_roles)

    def _role_guard(user: User = Depends(get_current_user)) -> User:
        if user.role not in allowed:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Role '{user.role}' is not authorized for this operation",
            )
        return user

    return _role_guard


def verify_ws_token(token: Optional[str], db: Session) -> Optional[User]:
    if not token:
        return None
    try:
        payload = decode_token(token, expected_type="access")
        user_id = payload.get("sub")
        if not user_id:
            return None
        user = db.execute(select(User).where(User.id == user_id)).scalar_one_or_none()
        return user if user and user.is_active else None
    except HTTPException:
        return None


def revoke_all_user_sessions(db: Session, user_id: str) -> None:
    db.execute(
        update(UserSession)
        .where(UserSession.user_id == user_id, UserSession.revoked_at.is_(None))
        .values(revoked_at=datetime.now(timezone.utc))
    )
    db.commit()


def seed_default_users(db: Session) -> None:
    seed_accounts = [
        ("admin@cityverse.local", "CityVerse Administrator", "Admin@CityVerse2026!", "ADMIN", "Command HQ"),
        ("operator@cityverse.local", "City Operations Lead", "Operator@CityVerse2026!", "CITY_OPERATOR", "City Operations"),
        ("police@cityverse.local", "District Police Command", "Police@CityVerse2026!", "POLICE", "Police Department"),
        ("fire@cityverse.local", "Fire & Rescue Command", "Fire@CityVerse2026!", "FIRE_DEPARTMENT", "Fire Department"),
        ("ems@cityverse.local", "Ambulance & EMS Unit", "Ems@CityVerse2026!", "AMBULANCE_EMS", "Ambulance & EMS"),
        ("hospital@cityverse.local", "Trauma Hospital Desk", "Hospital@CityVerse2026!", "HOSPITAL", "Hospital Network"),
        ("citizen@cityverse.local", "Verified Citizen", "Citizen@CityVerse2026!", "CITIZEN", "Public"),
    ]
    for email, name, pw, role, dept in seed_accounts:
        existing = db.execute(select(User).where(User.email == email)).scalar_one_or_none()
        if existing is None:
            db.add(
                User(
                    email=email,
                    full_name=name,
                    password_hash=hash_password(pw),
                    role=role,
                    department=dept,
                    is_active=True,
                )
            )
        elif existing.role != role:
            existing.role = role
            existing.department = dept
    db.commit()
