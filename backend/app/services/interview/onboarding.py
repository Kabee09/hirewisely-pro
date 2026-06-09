"""
Profile setup service
Handles onboarding state for both candidate and employer users.
Tells the frontend exactly which step a user is on after registration.
"""
from enum import Enum
from dataclasses import dataclass
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select

from app.models.models import CandidateProfile, EmployerProfile, JobPosting, User, UserRole


class OnboardingStep(str, Enum):
    # Candidate steps
    CANDIDATE_PROFILE  = "candidate_profile"    # step 1: name, college, CGPA…
    CANDIDATE_RESUME   = "candidate_resume"      # step 2: upload resume PDF
    CANDIDATE_COMPLETE = "candidate_complete"    # ✓ fully onboarded

    # Employer steps
    EMPLOYER_PROFILE   = "employer_profile"     # step 1: company, industry
    EMPLOYER_LOGO      = "employer_logo"        # step 2: logo upload (optional)
    EMPLOYER_FIRST_JOB = "employer_first_job"   # step 3: post first job
    EMPLOYER_COMPLETE  = "employer_complete"    # ✓ fully onboarded


@dataclass
class OnboardingStatus:
    step: OnboardingStep
    complete: bool
    progress_pct: int   # 0–100 for progress bar


async def get_onboarding_status(
    user_id: str,
    role: str,
    db: AsyncSession,
) -> OnboardingStatus:
    """
    Inspect DB state to determine where in onboarding a user currently is.
    Returns the next required step and progress percentage.
    """
    if role == UserRole.CANDIDATE.value:
        return await _candidate_onboarding(user_id, db)
    elif role == UserRole.EMPLOYER.value:
        return await _employer_onboarding(user_id, db)
    else:
        return OnboardingStatus(
            step=OnboardingStep.CANDIDATE_COMPLETE, complete=True, progress_pct=100
        )


async def _candidate_onboarding(user_id: str, db: AsyncSession) -> OnboardingStatus:
    result = await db.execute(
        select(CandidateProfile).where(CandidateProfile.user_id == user_id)
    )
    profile = result.scalar_one_or_none()

    if not profile:
        return OnboardingStatus(
            step=OnboardingStep.CANDIDATE_PROFILE,
            complete=False,
            progress_pct=10,
        )

    # Resume upload is optional — offer step but allow skip
    if not profile.resume_url:
        return OnboardingStatus(
            step=OnboardingStep.CANDIDATE_RESUME,
            complete=False,
            progress_pct=50,
        )

    return OnboardingStatus(
        step=OnboardingStep.CANDIDATE_COMPLETE,
        complete=True,
        progress_pct=100,
    )


async def _employer_onboarding(user_id: str, db: AsyncSession) -> OnboardingStatus:
    result = await db.execute(
        select(EmployerProfile).where(EmployerProfile.user_id == user_id)
    )
    emp = result.scalar_one_or_none()

    if not emp:
        return OnboardingStatus(
            step=OnboardingStep.EMPLOYER_PROFILE,
            complete=False,
            progress_pct=10,
        )

    # Logo is optional — proceed directly to first job posting
    jobs_result = await db.execute(
        select(JobPosting).where(JobPosting.employer_id == emp.id)
    )
    jobs = jobs_result.scalars().all()

    if not jobs:
        return OnboardingStatus(
            step=OnboardingStep.EMPLOYER_FIRST_JOB,
            complete=False,
            progress_pct=emp.logo_url and 70 or 55,
        )

    return OnboardingStatus(
        step=OnboardingStep.EMPLOYER_COMPLETE,
        complete=True,
        progress_pct=100,
    )
