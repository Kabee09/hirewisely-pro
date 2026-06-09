from fastapi import APIRouter, Depends, HTTPException, UploadFile, File
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
import os, shutil

from app.db.session import get_db
from app.models.models import EmployerProfile, JobPosting
from app.schemas.schemas import (
    EmployerProfileCreate, EmployerProfileOut,
    JobPostingCreate, JobPostingOut,
)
from app.core.security import CurrentUserDep
from app.core.ownership import assert_job_owned_by_employer
from uuid import UUID
from app.core.config import settings
from app.worker import generate_questions_task

router = APIRouter()


# ── Profile ───────────────────────────────────────────────
@router.post("/profile", response_model=EmployerProfileOut, status_code=201)
async def create_employer_profile(
    body: EmployerProfileCreate,
    current_user: CurrentUserDep,
    db: AsyncSession = Depends(get_db),
):
    if current_user.role != "employer":
        raise HTTPException(403, "Employers only")

    result = await db.execute(
        select(EmployerProfile).where(EmployerProfile.user_id == current_user.id)
    )
    if result.scalar_one_or_none():
        raise HTTPException(409, "Profile already exists")

    profile = EmployerProfile(user_id=current_user.id, **body.model_dump())
    db.add(profile)
    await db.flush()
    return profile


@router.put("/profile", response_model=EmployerProfileOut)
async def update_employer_profile(
    body: EmployerProfileCreate,
    current_user: CurrentUserDep,
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(EmployerProfile).where(EmployerProfile.user_id == current_user.id)
    )
    profile = result.scalar_one_or_none()
    if not profile:
        raise HTTPException(404, "Profile not found")
    for k, v in body.model_dump().items():
        setattr(profile, k, v)
    return profile


@router.get("/profile/me", response_model=EmployerProfileOut)
async def get_my_employer_profile(
    current_user: CurrentUserDep,
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(EmployerProfile).where(EmployerProfile.user_id == current_user.id)
    )
    profile = result.scalar_one_or_none()
    if not profile:
        raise HTTPException(404, "No employer profile found")
    return profile


@router.post("/profile/logo", status_code=200)
async def upload_logo(
    file: UploadFile = File(...),
    current_user: CurrentUserDep = None,
    db: AsyncSession = Depends(get_db),
):
    allowed = {"image/png", "image/jpeg", "image/webp"}
    if file.content_type not in allowed:
        raise HTTPException(400, "PNG, JPEG, or WebP only")

    result = await db.execute(
        select(EmployerProfile).where(EmployerProfile.user_id == current_user.id)
    )
    profile = result.scalar_one_or_none()
    if not profile:
        raise HTTPException(404, "Create your profile first")

    os.makedirs(f"{settings.LOCAL_MEDIA_PATH}/logos", exist_ok=True)
    ext = file.filename.rsplit(".", 1)[-1]
    path = f"{settings.LOCAL_MEDIA_PATH}/logos/{current_user.id}.{ext}"
    with open(path, "wb") as f:
        shutil.copyfileobj(file.file, f)

    profile.logo_url = f"/media/logos/{current_user.id}.{ext}"
    return {"logo_url": profile.logo_url}


@router.post("/profile/logo/skip", status_code=200)
async def skip_logo(
    current_user: CurrentUserDep,
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(EmployerProfile).where(EmployerProfile.user_id == current_user.id)
    )
    profile = result.scalar_one_or_none()
    if not profile:
        raise HTTPException(404, "Create your profile first")
    profile.logo_url = "__skipped__"
    return {"skipped": True}


# ── Job postings ──────────────────────────────────────────
@router.post("/jobs", response_model=JobPostingOut, status_code=201)
async def create_job(
    body: JobPostingCreate,
    current_user: CurrentUserDep,
    db: AsyncSession = Depends(get_db),
):
    if current_user.role != "employer":
        raise HTTPException(403, "Employers only")

    # Resolve employer profile id
    result = await db.execute(
        select(EmployerProfile).where(EmployerProfile.user_id == current_user.id)
    )
    emp = result.scalar_one_or_none()
    if not emp:
        raise HTTPException(400, "Complete your employer profile before posting a job")

    job = JobPosting(employer_id=emp.id, **body.model_dump())
    db.add(job)
    await db.flush()

    # Fire async question generation via Celery
    generate_questions_task.delay(str(job.id))

    return job


@router.get("/jobs", response_model=list[JobPostingOut])
async def list_my_jobs(
    current_user: CurrentUserDep,
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(EmployerProfile).where(EmployerProfile.user_id == current_user.id)
    )
    emp = result.scalar_one_or_none()
    if not emp:
        return []

    result = await db.execute(
        select(JobPosting).where(JobPosting.employer_id == emp.id)
    )
    return result.scalars().all()


@router.get("/jobs/{job_id}", response_model=JobPostingOut)
async def get_job(
    job_id: str,
    current_user: CurrentUserDep,
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(select(JobPosting).where(JobPosting.id == job_id))
    job = result.scalar_one_or_none()
    if not job:
        raise HTTPException(404, "Job posting not found")
    return job


@router.delete("/jobs/{job_id}", status_code=204)
async def deactivate_job(
    job_id: str,
    current_user: CurrentUserDep,
    db: AsyncSession = Depends(get_db),
):
    job = await assert_job_owned_by_employer(db, UUID(job_id), current_user)
    job.is_active = False
