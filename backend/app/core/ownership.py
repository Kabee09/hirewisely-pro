"""Shared ownership / access checks for interviews and job postings."""
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select

from app.core.security import CurrentUser
from app.models.models import (
    Interview,
    InterviewStatus,
    JobPosting,
    EmployerProfile,
    CandidateProfile,
)


async def get_employer_profile(db: AsyncSession, user_id: str) -> EmployerProfile | None:
    result = await db.execute(
        select(EmployerProfile).where(EmployerProfile.user_id == user_id)
    )
    return result.scalar_one_or_none()


async def get_candidate_profile(db: AsyncSession, user_id: str) -> CandidateProfile | None:
    result = await db.execute(
        select(CandidateProfile).where(CandidateProfile.user_id == user_id)
    )
    return result.scalar_one_or_none()


async def get_job_or_404(db: AsyncSession, job_id: UUID) -> JobPosting:
    result = await db.execute(select(JobPosting).where(JobPosting.id == job_id))
    job = result.scalar_one_or_none()
    if not job:
        raise HTTPException(404, "Job posting not found")
    return job


async def assert_job_owned_by_employer(
    db: AsyncSession,
    job_id: UUID,
    user: CurrentUser,
) -> JobPosting:
    if user.role == "admin":
        return await get_job_or_404(db, job_id)

    emp = await get_employer_profile(db, user.id)
    if not emp:
        raise HTTPException(403, "Employer profile required")

    job = await get_job_or_404(db, job_id)
    if job.employer_id != emp.id:
        raise HTTPException(403, "Not your job posting")
    return job


async def get_interview_or_404(db: AsyncSession, interview_id: UUID) -> Interview:
    result = await db.execute(select(Interview).where(Interview.id == interview_id))
    interview = result.scalar_one_or_none()
    if not interview:
        raise HTTPException(404, "Interview not found")
    return interview


async def assert_interview_access(
    db: AsyncSession,
    interview_id: UUID,
    user: CurrentUser,
    *,
    require_in_progress: bool = False,
) -> Interview:
    interview = await get_interview_or_404(db, interview_id)

    if user.role == "admin":
        if require_in_progress and interview.status != InterviewStatus.IN_PROGRESS:
            raise HTTPException(400, f"Interview is not in progress (status: {interview.status})")
        return interview

    if user.role == "candidate":
        cand = await get_candidate_profile(db, user.id)
        if not cand or str(cand.id) != str(interview.candidate_id):
            raise HTTPException(403, "Not your interview")
        if require_in_progress and interview.status != InterviewStatus.IN_PROGRESS:
            raise HTTPException(400, f"Interview is not in progress (status: {interview.status})")
        return interview

    if user.role == "employer":
        job = await get_job_or_404(db, interview.job_posting_id)
        emp = await get_employer_profile(db, user.id)
        if not emp or job.employer_id != emp.id:
            raise HTTPException(403, "Not your interview")
        return interview

    raise HTTPException(403, "Access denied")
