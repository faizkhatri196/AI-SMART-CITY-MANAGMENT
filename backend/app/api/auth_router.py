from datetime import datetime, timedelta, timezone
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import settings
from app.core.auth import (
    ADMIN_ROLES,
    ROLES,
    create_access_token,
    create_refresh_token,
    decode_token,
    get_current_user,
    hash_password,
    hash_token,
    record_audit,
    require_roles,
    revoke_all_user_sessions,
    verify_password,
)
from app.db.database import get_db
from app.db.models import AuditLog, User, UserSession, new_uuid

auth_router = APIRouter(prefix="/api/v1", tags=["Authentication & Users"])


class RegisterRequest(BaseModel):
    email: str = Field(..., min_length=5, max_length=255)
    full_name: str = Field(..., min_length=2, max_length=120)
    password: str = Field(..., min_length=8, max_length=128)


class LoginRequest(BaseModel):
    email: str = Field(..., min_length=5, max_length=255)
    password: str = Field(..., min_length=1, max_length=128)


class RefreshRequest(BaseModel):
    refresh_token: str = Field(..., min_length=10)


class LogoutRequest(BaseModel):
    refresh_token: Optional[str] = None


class UpdateUserRoleRequest(BaseModel):
    role: str
    is_active: Optional[bool] = None
    department: Optional[str] = None


def _user_dict(user: User) -> dict:
    return {
        "id": user.id,
        "email": user.email,
        "full_name": user.full_name,
        "role": user.role,
        "department": user.department,
        "is_active": user.is_active,
        "created_at": user.created_at.isoformat() if user.created_at else None,
        "last_login_at": user.last_login_at.isoformat() if user.last_login_at else None,
    }


def _issue_session_tokens(user: User, request: Request, db: Session) -> dict:
    session_id = new_uuid()
    refresh_token = create_refresh_token(user, session_id)
    access_token = create_access_token(user)
    session = UserSession(
        id=session_id,
        user_id=user.id,
        refresh_token_hash=hash_token(refresh_token),
        user_agent=(request.headers.get("user-agent") or "")[:255],
        ip_address=request.client.host if request.client else None,
        expires_at=datetime.now(timezone.utc) + timedelta(days=settings.REFRESH_TOKEN_EXPIRE_DAYS),
    )
    user.last_login_at = datetime.now(timezone.utc)
    db.add(session)
    db.commit()
    return {
        "access_token": access_token,
        "refresh_token": refresh_token,
        "token_type": "bearer",
        "expires_in": settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
        "user": _user_dict(user),
    }


@auth_router.post("/auth/register", status_code=status.HTTP_201_CREATED)
def register(payload: RegisterRequest, request: Request, db: Session = Depends(get_db)):
    email = payload.email.strip().lower()
    if db.execute(select(User).where(User.email == email)).scalar_one_or_none() is not None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Email is already registered")

    user = User(
        email=email,
        full_name=payload.full_name.strip(),
        password_hash=hash_password(payload.password),
        role="CITIZEN",
        department="Public",
        is_active=True,
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    tokens = _issue_session_tokens(user, request, db)
    record_audit(
        db,
        action="USER_REGISTER",
        resource="/api/v1/auth/register",
        user=user,
        ip_address=request.client.host if request.client else None,
        status_code=201,
    )
    return tokens


@auth_router.post("/auth/login")
def login(payload: LoginRequest, request: Request, db: Session = Depends(get_db)):
    email = payload.email.strip().lower()
    user = db.execute(select(User).where(User.email == email)).scalar_one_or_none()

    if not user or not verify_password(payload.password, user.password_hash):
        record_audit(
            db,
            action="USER_LOGIN_FAILED",
            resource="/api/v1/auth/login",
            ip_address=request.client.host if request.client else None,
            status_code=401,
            details={"email": email},
        )
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid email or password")

    if not user.is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Account is disabled")

    tokens = _issue_session_tokens(user, request, db)
    record_audit(
        db,
        action="USER_LOGIN",
        resource="/api/v1/auth/login",
        user=user,
        ip_address=request.client.host if request.client else None,
        status_code=200,
    )
    return tokens


@auth_router.post("/auth/refresh")
def refresh_tokens(payload: RefreshRequest, request: Request, db: Session = Depends(get_db)):
    decoded = decode_token(payload.refresh_token, expected_type="refresh")
    user_id = decoded.get("sub")
    session_id = decoded.get("sid")
    if not user_id or not session_id:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid refresh token")

    session = db.execute(
        select(UserSession).where(UserSession.id == session_id, UserSession.user_id == user_id)
    ).scalar_one_or_none()
    if not session:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Session not found")

    if session.revoked_at is not None:
        revoke_all_user_sessions(db, user_id)
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Refresh token already revoked")

    expires_at = session.expires_at
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    if expires_at < datetime.now(timezone.utc):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Refresh token expired")

    if session.refresh_token_hash != hash_token(payload.refresh_token):
        revoke_all_user_sessions(db, user_id)
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Refresh token mismatch")

    user = db.execute(select(User).where(User.id == user_id)).scalar_one_or_none()
    if not user or not user.is_active:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User inactive or not found")

    session.revoked_at = datetime.now(timezone.utc)
    db.commit()
    return _issue_session_tokens(user, request, db)


@auth_router.post("/auth/logout")
def logout(
    payload: LogoutRequest,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if payload.refresh_token:
        try:
            decoded = decode_token(payload.refresh_token, expected_type="refresh")
            sid = decoded.get("sid")
            if sid:
                session = db.execute(
                    select(UserSession).where(UserSession.id == sid, UserSession.user_id == current_user.id)
                ).scalar_one_or_none()
                if session and session.revoked_at is None:
                    session.revoked_at = datetime.now(timezone.utc)
                    db.commit()
        except HTTPException:
            pass
    else:
        revoke_all_user_sessions(db, current_user.id)

    record_audit(
        db,
        action="USER_LOGOUT",
        resource="/api/v1/auth/logout",
        user=current_user,
        ip_address=request.client.host if request.client else None,
        status_code=200,
    )
    return {"status": "LOGGED_OUT"}


@auth_router.get("/auth/me")
def get_me(current_user: User = Depends(get_current_user)):
    return {"user": _user_dict(current_user)}


@auth_router.get("/users")
def list_users(
    current_user: User = Depends(require_roles(ADMIN_ROLES)),
    db: Session = Depends(get_db),
):
    res = db.execute(select(User).order_by(User.created_at.desc()))
    return {"users": [_user_dict(u) for u in res.scalars().all()], "available_roles": list(ROLES)}


@auth_router.patch("/users/{user_id}/role")
def update_user_role(
    user_id: str,
    payload: UpdateUserRoleRequest,
    request: Request,
    current_user: User = Depends(require_roles(ADMIN_ROLES)),
    db: Session = Depends(get_db),
):
    if payload.role not in ROLES:
        raise HTTPException(status_code=400, detail=f"Invalid role. Must be one of: {', '.join(ROLES)}")
    if payload.role == "SUPER_ADMIN" and current_user.role != "SUPER_ADMIN":
        raise HTTPException(status_code=403, detail="Only SUPER_ADMIN can assign SUPER_ADMIN role")

    target = db.execute(select(User).where(User.id == user_id)).scalar_one_or_none()
    if not target:
        raise HTTPException(status_code=404, detail="User not found")

    old_role = target.role
    target.role = payload.role
    if payload.is_active is not None:
        target.is_active = payload.is_active
    if payload.department is not None:
        target.department = payload.department
    db.commit()
    db.refresh(target)

    record_audit(
        db,
        action="USER_ROLE_UPDATED",
        resource=f"/api/v1/users/{user_id}/role",
        user=current_user,
        ip_address=request.client.host if request.client else None,
        status_code=200,
        details={"target_email": target.email, "old_role": old_role, "new_role": target.role},
    )
    return {"user": _user_dict(target)}


@auth_router.get("/audit-logs")
def get_audit_logs(
    limit: int = 50,
    current_user: User = Depends(require_roles(ADMIN_ROLES)),
    db: Session = Depends(get_db),
):
    res = db.execute(select(AuditLog).order_by(AuditLog.created_at.desc()).limit(min(limit, 200)))
    logs = res.scalars().all()
    return {
        "logs": [
            {
                "id": l.id,
                "user_email": l.user_email,
                "role": l.role,
                "action": l.action,
                "resource": l.resource,
                "ip_address": l.ip_address,
                "status_code": l.status_code,
                "details": l.details_json,
                "created_at": l.created_at.isoformat() if l.created_at else None,
            }
            for l in logs
        ]
    }
