"""Authentication and admin user management endpoints."""
from __future__ import annotations

from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.database.session import get_db
from app.models.entities import Repository, User
from app.schemas.auth import (
    AdminUserItem,
    AdminUsersResponse,
    AuthLoginRequest,
    AuthRegisterRequest,
    AuthTokenResponse,
    UserResponse,
)
from app.services.auth import (
    create_access_token,
    get_current_user,
    hash_password,
    normalize_username,
    require_admin,
    validate_username,
    verify_password,
)

router = APIRouter(tags=["auth"])


@router.post("/api/auth/register", response_model=AuthTokenResponse, status_code=status.HTTP_201_CREATED)
def register(payload: AuthRegisterRequest, db: Session = Depends(get_db)) -> AuthTokenResponse:
    try:
        username = validate_username(payload.username)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))

    existing = db.scalar(select(User).where(func.lower(User.username) == username))
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Username '{username}' is already taken.",
        )

    user = User(
        username=username,
        password_hash=hash_password(payload.password),
        role="user",
        is_active=True,
        last_login_at=datetime.now(timezone.utc),
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    token, expires_in = create_access_token(user)
    return AuthTokenResponse(
        access_token=token,
        expires_in=expires_in,
        user=UserResponse.model_validate(user),
    )


@router.post("/api/auth/login", response_model=AuthTokenResponse)
def login(payload: AuthLoginRequest, db: Session = Depends(get_db)) -> AuthTokenResponse:
    username = normalize_username(payload.username)
    user = db.scalar(select(User).where(func.lower(User.username) == username))
    if user is None or not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid username or password.",
        )
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This account has been disabled.",
        )

    user.last_login_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(user)

    token, expires_in = create_access_token(user)
    return AuthTokenResponse(
        access_token=token,
        expires_in=expires_in,
        user=UserResponse.model_validate(user),
    )


@router.get("/api/auth/me", response_model=UserResponse)
def get_me(current_user: User = Depends(get_current_user)) -> UserResponse:
    return UserResponse.model_validate(current_user)


@router.get("/api/admin/users", response_model=AdminUsersResponse)
def list_users(
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> AdminUsersResponse:
    users = list(db.scalars(select(User).order_by(User.created_at.desc())).all())
    repo_counts_rows = db.execute(
        select(Repository.owner_id, func.count(Repository.id))
        .where(Repository.owner_id.is_not(None))
        .group_by(Repository.owner_id)
    ).all()
    repo_counts = {int(owner_id): int(count) for owner_id, count in repo_counts_rows}
    total_repos = int(db.scalar(select(func.count(Repository.id))) or 0)
    active_users = sum(1 for u in users if u.is_active)
    admin_count = sum(1 for u in users if u.role == "admin")
    return AdminUsersResponse(
        total_users=len(users),
        active_users=active_users,
        admin_count=admin_count,
        total_repos=total_repos,
        users=[
            AdminUserItem(
                **UserResponse.model_validate(u).model_dump(),
                repo_count=repo_counts.get(u.id, 0),
            )
            for u in users
        ],
    )


@router.delete("/api/admin/users/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_user(
    user_id: int,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> None:
    if user_id == admin.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You cannot delete your own admin account.",
        )
    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")
    db.delete(user)
    db.commit()
