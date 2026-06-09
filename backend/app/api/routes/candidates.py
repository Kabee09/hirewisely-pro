from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Query
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, and_
from uuid import UUID
import os, shutil

from app.db.session import get_db
from app.models.models import CandidateProfile, Interview, InterviewStatus, JobPosting, User
from app.schemas.schemas import CandidateProfileCreate, CandidateProfileOut
from app.core.security import CurrentUserDep, require_role
from app.core.ownership import assert_job_owned_by_employer
from app.core.config import settings

router = APIRouter()


# ── Create / update profile ───────────────────────────────
@router.post("/profile", response_model=CandidateProfileOut, status_code=201)
async def create_profile(
    body: CandidateProfileCreate,
    current_user: CurrentUserDep,
    db: AsyncSession = Depends(get_db),
):
    if current_user.role != "candidate":
        raise HTTPException(403, "Only candidates can create a candidate profile")

    result = await db.execute(
        select(CandidateProfile).where(CandidateProfile.user_id == current_user.id)
    )
    existing = result.scalar_one_or_none()
    if existing:
        raise HTTPException(409, "Profile already exists — use PUT to update")

    profile = CandidateProfile(user_id=current_user.id, **body.model_dump())
    db.add(profile)
    await db.flush()
    return profile


@router.put("/profile", response_model=CandidateProfileOut)
async def update_profile(
    body: CandidateProfileCreate,
    current_user: CurrentUserDep,
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(CandidateProfile).where(CandidateProfile.user_id == current_user.id)
    )
    profile = result.scalar_one_or_none()
    if not profile:
        raise HTTPException(404, "Profile not found — POST to create it first")

    for k, v in body.model_dump().items():
        setattr(profile, k, v)
    return profile


@router.get("/profile/me", response_model=CandidateProfileOut)
async def get_my_profile(
    current_user: CurrentUserDep,
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(CandidateProfile).where(CandidateProfile.user_id == current_user.id)
    )
    profile = result.scalar_one_or_none()
    if not profile:
        raise HTTPException(404, "Profile not set up yet")
    return profile


# ── Resume upload ─────────────────────────────────────────
@router.post("/profile/resume", status_code=200)
async def upload_resume(
    file: UploadFile = File(...),
    current_user: CurrentUserDep = None,
    db: AsyncSession = Depends(get_db),
):
    if file.content_type != "application/pdf":
        raise HTTPException(400, "Only PDF resumes accepted")
    if file.size and file.size > 5 * 1024 * 1024:
        raise HTTPException(400, "Resume must be under 5 MB")

    result = await db.execute(
        select(CandidateProfile).where(CandidateProfile.user_id == current_user.id)
    )
    profile = result.scalar_one_or_none()
    if not profile:
        raise HTTPException(404, "Create your profile before uploading a resume")

    os.makedirs(f"{settings.LOCAL_MEDIA_PATH}/resumes", exist_ok=True)
    path = f"{settings.LOCAL_MEDIA_PATH}/resumes/{current_user.id}.pdf"
    with open(path, "wb") as f:
        shutil.copyfileobj(file.file, f)

    profile.resume_url = f"/media/resumes/{current_user.id}.pdf"
    return {"resume_url": profile.resume_url}


@router.post("/profile/resume/skip", status_code=200)
async def skip_resume(
    current_user: CurrentUserDep,
    db: AsyncSession = Depends(get_db),
):
    """Optional resume step — mark as skipped so onboarding can continue."""
    result = await db.execute(
        select(CandidateProfile).where(CandidateProfile.user_id == current_user.id)
    )
    profile = result.scalar_one_or_none()
    if not profile:
        raise HTTPException(404, "Create your profile first")
    profile.resume_url = "__skipped__"
    return {"skipped": True}


# ── Employer: list candidates eligible for a job drive ──
@router.get("/", response_model=list[CandidateProfileOut])
async def list_candidates(
    job_posting_id: UUID | None = Query(None, description="Filter by job eligibility"),
    min_cgpa: float = Query(0.0),
    batch: int | None = Query(None),
    db: AsyncSession = Depends(get_db),
    current_user: CurrentUserDep = None,
):
    if current_user.role not in ("employer", "admin"):
        raise HTTPException(403, "Employers only")

    if not job_posting_id:
        raise HTTPException(400, "job_posting_id is required")

    await assert_job_owned_by_employer(db, job_posting_id, current_user)

    filters = []
    if min_cgpa:
        filters.append(CandidateProfile.cgpa >= min_cgpa)
    if batch:
        filters.append(CandidateProfile.batch == batch)

    # If job_posting_id given, pull eligibility thresholds from that posting
    if job_posting_id:
        jp_result = await db.execute(
            select(JobPosting).where(JobPosting.id == job_posting_id)
        )
        job = jp_result.scalar_one_or_none()
        if job:
            if job.required_cgpa:
                filters.append(CandidateProfile.cgpa >= job.required_cgpa)
            if job.required_batch:
                filters.append(CandidateProfile.batch == job.required_batch)

    q = select(CandidateProfile)
    if filters:
        q = q.where(and_(*filters))

    result = await db.execute(q)
    return result.scalars().all()


# ── Single candidate (employer view) ─────────────────────
@router.get("/{candidate_id}", response_model=CandidateProfileOut)
async def get_candidate(
    candidate_id: UUID,
    db: AsyncSession = Depends(get_db),
    current_user: CurrentUserDep = None,
):
    if current_user.role not in ("employer", "admin"):
        raise HTTPException(403, "Employers only")

    result = await db.execute(
        select(CandidateProfile).where(CandidateProfile.id == candidate_id)
    )
    profile = result.scalar_one_or_none()
    if not profile:
        raise HTTPException(404, "Candidate not found")
    return profile
