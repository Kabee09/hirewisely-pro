from fastapi import APIRouter, Depends, HTTPException, status, Body
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from pydantic import BaseModel

from app.db.session import get_db
from app.models.models import User, CandidateProfile, EmployerProfile, UserRole
from app.schemas.schemas import RegisterRequest, LoginRequest, TokenResponse
from app.core.security import (
    hash_password, verify_password, validate_password_strength,
    create_access_token, create_refresh_token, decode_token,
    get_current_user, CurrentUser, CurrentUserDep,
)

router = APIRouter()


class MeResponse(BaseModel):
    id: str
    email: str
    role: str
    has_profile: bool


class RefreshRequest(BaseModel):
    refresh_token: str


class ChangePasswordRequest(BaseModel):
    current_password: str
    new_password: str


# ── Register ──────────────────────────────────────────────
@router.post("/register", response_model=TokenResponse, status_code=201)
async def register(body: RegisterRequest, db: AsyncSession = Depends(get_db)):
    # Check duplicate
    result = await db.execute(select(User).where(User.email == body.email))
    if result.scalar_one_or_none():
        raise HTTPException(status_code=409, detail="Email already registered")

    # Password strength
    failures = validate_password_strength(body.password)
    if failures:
        raise HTTPException(status_code=422, detail={"password_errors": failures})

    user = User(
        email=body.email,
        hashed_pw=hash_password(body.password),
        role=body.role,
    )
    db.add(user)
    await db.flush()   # get user.id without committing

    token_data = {"sub": str(user.id), "email": user.email, "role": user.role.value}
    return TokenResponse(
        access_token=create_access_token(token_data),
        refresh_token=create_refresh_token(token_data),
        role=user.role,
    )


# ── Login ─────────────────────────────────────────────────
@router.post("/login", response_model=TokenResponse)
async def login(body: LoginRequest, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(User).where(User.email == body.email))
    user = result.scalar_one_or_none()

    if not user or not verify_password(body.password, user.hashed_pw):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
        )
    if not user.is_active:
        raise HTTPException(status_code=403, detail="Account disabled — contact support")

    token_data = {"sub": str(user.id), "email": user.email, "role": user.role.value}
    return TokenResponse(
        access_token=create_access_token(token_data),
        refresh_token=create_refresh_token(token_data),
        role=user.role,
    )


# ── Refresh ───────────────────────────────────────────────
@router.post("/refresh", response_model=TokenResponse)
async def refresh(body: RefreshRequest, db: AsyncSession = Depends(get_db)):
    payload = decode_token(body.refresh_token)
    if payload.get("type") != "refresh":
        raise HTTPException(status_code=401, detail="Invalid refresh token")

    result = await db.execute(select(User).where(User.id == payload["sub"]))
    user = result.scalar_one_or_none()
    if not user or not user.is_active:
        raise HTTPException(status_code=401, detail="User not found or disabled")

    token_data = {"sub": str(user.id), "email": user.email, "role": user.role.value}
    return TokenResponse(
        access_token=create_access_token(token_data),
        refresh_token=create_refresh_token(token_data),
        role=user.role,
    )


# ── Me ────────────────────────────────────────────────────
@router.get("/me", response_model=MeResponse)
async def me(current_user: CurrentUserDep, db: AsyncSession = Depends(get_db)):
    has_profile = False
    if current_user.role == "candidate":
        r = await db.execute(
            select(CandidateProfile).where(CandidateProfile.user_id == current_user.id)
        )
        has_profile = r.scalar_one_or_none() is not None
    elif current_user.role == "employer":
        r = await db.execute(
            select(EmployerProfile).where(EmployerProfile.user_id == current_user.id)
        )
        has_profile = r.scalar_one_or_none() is not None

    return MeResponse(
        id=current_user.id,
        email=current_user.email,
        role=current_user.role,
        has_profile=has_profile,
    )


# ── Change password ───────────────────────────────────────
@router.post("/change-password", status_code=204)
async def change_password(
    body: ChangePasswordRequest,
    current_user: CurrentUserDep,
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(select(User).where(User.id == current_user.id))
    user = result.scalar_one_or_none()

    if not verify_password(body.current_password, user.hashed_pw):
        raise HTTPException(status_code=400, detail="Current password is incorrect")

    failures = validate_password_strength(body.new_password)
    if failures:
        raise HTTPException(status_code=422, detail={"password_errors": failures})

    user.hashed_pw = hash_password(body.new_password)


# ── Deactivate account ────────────────────────────────────
@router.delete("/account", status_code=204)
async def deactivate_account(
    current_user: CurrentUserDep,
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(select(User).where(User.id == current_user.id))
    user = result.scalar_one_or_none()
    user.is_active = False


# ── Onboarding status ─────────────────────────────────────
@router.get("/onboarding")
async def onboarding_status(
    current_user: CurrentUserDep,
    db: AsyncSession = Depends(get_db),
):
    from app.services.interview.onboarding import get_onboarding_status
    status = await get_onboarding_status(current_user.id, current_user.role, db)
    return {
        "step":         status.step,
        "complete":     status.complete,
        "progress_pct": status.progress_pct,
    }
