from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from uuid import UUID
from datetime import datetime

from app.db.session import get_db
from app.models.models import (
    Interview, InterviewStatus, CandidateDecision,
    CandidateProfile, JobPosting, EmployerProfile,
)
from app.schemas.schemas import InterviewSchedule, InterviewOut, InterviewDetailOut
from app.core.security import CurrentUserDep
from app.core.ownership import (
    assert_job_owned_by_employer,
    assert_interview_access,
    get_employer_profile,
)
from app.services.interview.eligibility import check_eligibility
from app.worker import score_interview_task

router = APIRouter()


def _interview_detail(iv, cand, job) -> InterviewDetailOut:
    return InterviewDetailOut(
        id=iv.id,
        candidate_id=iv.candidate_id,
        job_posting_id=iv.job_posting_id,
        status=iv.status,
        decision=iv.decision,
        scheduled_at=iv.scheduled_at,
        started_at=iv.started_at,
        completed_at=iv.completed_at,
        answer_score=iv.answer_score,
        emotion_score=iv.emotion_score,
        proctoring_score=iv.proctoring_score,
        composite_score=iv.composite_score,
        proctor_flags=iv.proctor_flags,
        video_url=iv.video_url,
        created_at=iv.created_at,
        candidate_name=cand.name or "—",
        candidate_college=cand.college or "—",
        candidate_department=cand.department or "—",
        candidate_cgpa=cand.cgpa or 0.0,
        candidate_batch=cand.batch or 0,
        job_title=job.title,
    )


@router.get("/", response_model=list[InterviewOut])
async def list_interviews(
    job_posting_id: UUID | None = None,
    current_user: CurrentUserDep = None,
    db: AsyncSession = Depends(get_db),
):
    q = select(Interview)

    if current_user.role == "candidate":
        cand_r = await db.execute(
            select(CandidateProfile).where(CandidateProfile.user_id == current_user.id)
        )
        cand = cand_r.scalar_one_or_none()
        if cand:
            q = q.where(Interview.candidate_id == cand.id)
    elif current_user.role == "employer":
        emp = await get_employer_profile(db, current_user.id)
        if not emp:
            return []
        job_ids_r = await db.execute(
            select(JobPosting.id).where(JobPosting.employer_id == emp.id)
        )
        job_ids = [row[0] for row in job_ids_r.all()]
        if not job_ids:
            return []
        q = q.where(Interview.job_posting_id.in_(job_ids))

    if job_posting_id:
        if current_user.role == "employer":
            await assert_job_owned_by_employer(db, job_posting_id, current_user)
        q = q.where(Interview.job_posting_id == job_posting_id)

    result = await db.execute(q.order_by(Interview.created_at.desc()))
    return result.scalars().all()


@router.get("/employer", response_model=list[InterviewDetailOut])
async def list_employer_interviews(
    job_posting_id: UUID | None = None,
    status: InterviewStatus | None = None,
    decision: CandidateDecision | None = None,
    has_video: bool | None = None,
    current_user: CurrentUserDep = None,
    db: AsyncSession = Depends(get_db),
):
    """Employer portal — interviews with candidate + job details."""
    if current_user.role not in ("employer", "admin"):
        raise HTTPException(403, "Employers only")

    emp = await get_employer_profile(db, current_user.id)
    if not emp:
        return []

    job_ids_r = await db.execute(
        select(JobPosting.id).where(JobPosting.employer_id == emp.id)
    )
    job_ids = [row[0] for row in job_ids_r.all()]
    if not job_ids:
        return []

    q = (
        select(Interview, CandidateProfile, JobPosting)
        .join(CandidateProfile, Interview.candidate_id == CandidateProfile.id)
        .join(JobPosting, Interview.job_posting_id == JobPosting.id)
        .where(Interview.job_posting_id.in_(job_ids))
    )
    if job_posting_id:
        await assert_job_owned_by_employer(db, job_posting_id, current_user)
        q = q.where(Interview.job_posting_id == job_posting_id)
    if status:
        q = q.where(Interview.status == status)
    if decision:
        q = q.where(Interview.decision == decision)
    if has_video is True:
        q = q.where(Interview.video_url.isnot(None))
    elif has_video is False:
        q = q.where(Interview.video_url.is_(None))

    result = await db.execute(q.order_by(Interview.created_at.desc()))
    return [_interview_detail(iv, cand, job) for iv, cand, job in result.all()]


@router.post("/schedule", response_model=InterviewOut, status_code=201)
async def schedule_interview(
    body: InterviewSchedule,
    current_user: CurrentUserDep,
    db: AsyncSession = Depends(get_db),
):
    if current_user.role not in ("employer", "admin"):
        raise HTTPException(403, "Employers only")

    job = await assert_job_owned_by_employer(db, body.job_posting_id, current_user)

    cand_r = await db.execute(
        select(CandidateProfile).where(CandidateProfile.id == body.candidate_id)
    )
    candidate = cand_r.scalar_one_or_none()
    if not candidate:
        raise HTTPException(404, "Candidate not found")

    eligibility = check_eligibility(candidate, job)
    if not eligibility.eligible:
        raise HTTPException(
            422,
            detail={
                "message": "Candidate does not meet job requirements",
                "reasons": eligibility.reasons,
            },
        )

    existing_r = await db.execute(
        select(Interview).where(
            Interview.candidate_id == body.candidate_id,
            Interview.job_posting_id == body.job_posting_id,
            Interview.status.in_([InterviewStatus.SCHEDULED, InterviewStatus.IN_PROGRESS]),
        )
    )
    if existing_r.scalar_one_or_none():
        raise HTTPException(409, "Interview already scheduled for this candidate and job")

    interview = Interview(
        candidate_id=body.candidate_id,
        job_posting_id=body.job_posting_id,
        status=InterviewStatus.SCHEDULED,
        scheduled_at=body.scheduled_at or datetime.utcnow(),
    )
    db.add(interview)
    await db.flush()
    return interview


@router.get("/{interview_id}", response_model=InterviewOut)
async def get_interview(
    interview_id: UUID,
    current_user: CurrentUserDep,
    db: AsyncSession = Depends(get_db),
):
    return await assert_interview_access(db, interview_id, current_user)


@router.post("/{interview_id}/start", response_model=InterviewOut)
async def start_interview(
    interview_id: UUID,
    current_user: CurrentUserDep,
    db: AsyncSession = Depends(get_db),
):
    interview = await assert_interview_access(db, interview_id, current_user)

    if current_user.role == "employer":
        raise HTTPException(403, "Only candidates can start interviews")

    if interview.status != InterviewStatus.SCHEDULED:
        raise HTTPException(400, f"Cannot start — current status: {interview.status}")

    interview.status = InterviewStatus.IN_PROGRESS
    interview.started_at = datetime.utcnow()
    return interview


@router.post("/{interview_id}/complete", response_model=InterviewOut)
async def complete_interview(
    interview_id: UUID,
    current_user: CurrentUserDep,
    db: AsyncSession = Depends(get_db),
):
    interview = await assert_interview_access(
        db, interview_id, current_user, require_in_progress=True
    )

    if current_user.role == "employer":
        raise HTTPException(403, "Only candidates can complete interviews")

    interview.status = InterviewStatus.COMPLETED
    interview.completed_at = datetime.utcnow()
    await db.flush()

    score_interview_task.delay(str(interview_id))
    return interview


@router.post("/{interview_id}/flag", status_code=204)
async def add_proctor_flag(
    interview_id: UUID,
    flag_type: str,
    severity: str = "medium",
    current_user: CurrentUserDep = None,
    db: AsyncSession = Depends(get_db),
):
    interview = await assert_interview_access(db, interview_id, current_user)

    flags = interview.proctor_flags or []
    flags.append({
        "type": flag_type,
        "severity": severity,
        "timestamp": datetime.utcnow().isoformat(),
    })
    interview.proctor_flags = flags
