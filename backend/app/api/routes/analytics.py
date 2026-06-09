from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func
from uuid import UUID

from app.db.session import get_db
from app.models.models import (
    Interview, CandidateProfile, JobPosting,
    InterviewStatus, CandidateDecision, EmployerProfile,
)
from app.schemas.schemas import CandidateRankEntry, AnalyticsSummary
from app.core.security import CurrentUserDep
from app.core.ownership import assert_job_owned_by_employer, assert_interview_access

router = APIRouter()


@router.get("/summary", response_model=AnalyticsSummary)
async def analytics_summary(
    job_posting_id: UUID,
    current_user: CurrentUserDep,
    db: AsyncSession = Depends(get_db),
):
    if current_user.role not in ("employer", "admin"):
        raise HTTPException(403, "Employers only")

    await assert_job_owned_by_employer(db, job_posting_id, current_user)

    result = await db.execute(
        select(Interview).where(Interview.job_posting_id == job_posting_id)
    )
    interviews = result.scalars().all()

    completed    = [iv for iv in interviews if iv.status == InterviewStatus.COMPLETED]
    shortlisted  = [iv for iv in interviews if iv.decision == CandidateDecision.SHORTLISTED]
    scores       = [iv.composite_score for iv in completed if iv.composite_score is not None]

    avg_score = round(sum(scores) / len(scores), 1) if scores else 0.0

    # Score distribution buckets
    buckets = {"0-20": 0, "20-40": 0, "40-60": 0, "60-80": 0, "80-100": 0}
    for s in scores:
        if s < 20:   buckets["0-20"]   += 1
        elif s < 40: buckets["20-40"]  += 1
        elif s < 60: buckets["40-60"]  += 1
        elif s < 80: buckets["60-80"]  += 1
        else:        buckets["80-100"] += 1

    return AnalyticsSummary(
        total_candidates=len(interviews),
        completed_interviews=len(completed),
        avg_composite_score=avg_score,
        shortlisted=len(shortlisted),
        score_distribution=buckets,
        top_domains=[],   # filled in Phase 9
    )


@router.get("/rankings", response_model=list[CandidateRankEntry])
async def candidate_rankings(
    job_posting_id: UUID,
    limit: int = Query(50, ge=1, le=200),
    current_user: CurrentUserDep = None,
    db: AsyncSession = Depends(get_db),
):
    if current_user.role not in ("employer", "admin"):
        raise HTTPException(403, "Employers only")

    await assert_job_owned_by_employer(db, job_posting_id, current_user)

    result = await db.execute(
        select(Interview, CandidateProfile)
        .join(CandidateProfile, Interview.candidate_id == CandidateProfile.id)
        .where(
            Interview.job_posting_id == job_posting_id,
            Interview.status == InterviewStatus.COMPLETED,
            Interview.composite_score.isnot(None),
        )
        .order_by(Interview.composite_score.desc())
        .limit(limit)
    )
    rows = result.all()

    return [
        CandidateRankEntry(
            interview_id=row.Interview.id,
            candidate_id=row.CandidateProfile.id,
            name=row.CandidateProfile.name or "—",
            college=row.CandidateProfile.college or "—",
            cgpa=row.CandidateProfile.cgpa or 0.0,
            composite_score=row.Interview.composite_score,
            answer_score=row.Interview.answer_score or 0.0,
            emotion_score=row.Interview.emotion_score or 0.0,
            proctoring_score=row.Interview.proctoring_score or 0.0,
            decision=row.Interview.decision,
        )
        for row in rows
    ]


@router.patch("/interviews/{interview_id}/decision", status_code=204)
async def update_decision(
    interview_id: UUID,
    decision: CandidateDecision,
    current_user: CurrentUserDep,
    db: AsyncSession = Depends(get_db),
):
    """Employer manually overrides the AI decision."""
    if current_user.role not in ("employer", "admin"):
        raise HTTPException(403, "Employers only")

    interview = await assert_interview_access(db, interview_id, current_user)
    interview.decision = decision


# ── Phase 9: Enhanced analytics endpoints ─────────────────

@router.get("/domain-breakdown")
async def domain_breakdown(
    job_posting_id: UUID,
    current_user: CurrentUserDep,
    db: AsyncSession = Depends(get_db),
):
    """Average BERT score per question domain."""
    if current_user.role not in ("employer", "admin"):
        raise HTTPException(403, "Employers only")

    await assert_job_owned_by_employer(db, job_posting_id, current_user)

    from app.models.models import CandidateAnswer, Question
    from sqlalchemy import func

    result = await db.execute(
        select(Question.domain_tag, func.avg(CandidateAnswer.bert_score).label("avg_score"),
               func.count(CandidateAnswer.id).label("total_answers"))
        .join(CandidateAnswer, CandidateAnswer.question_id == Question.id)
        .join(Interview, CandidateAnswer.interview_id == Interview.id)
        .where(Interview.job_posting_id == job_posting_id)
        .group_by(Question.domain_tag)
        .order_by(func.avg(CandidateAnswer.bert_score).desc())
    )
    rows = result.all()
    return [{"domain": r.domain_tag, "avg_score": round((r.avg_score or 0)*100, 1),
             "total_answers": r.total_answers} for r in rows]


@router.get("/emotion-trends")
async def emotion_trends(
    job_posting_id: UUID,
    current_user: CurrentUserDep,
    db: AsyncSession = Depends(get_db),
):
    """Aggregate emotion distribution across all candidates."""
    if current_user.role not in ("employer", "admin"):
        raise HTTPException(403, "Employers only")

    await assert_job_owned_by_employer(db, job_posting_id, current_user)

    from app.models.models import CandidateAnswer

    result = await db.execute(
        select(CandidateAnswer.emotion_data)
        .join(Interview, CandidateAnswer.interview_id == Interview.id)
        .where(Interview.job_posting_id == job_posting_id,
               CandidateAnswer.emotion_data.isnot(None))
    )
    rows = result.scalars().all()
    if not rows:
        return {}

    aggregated = {}
    for ed in rows:
        if isinstance(ed, dict):
            for k, v in ed.items():
                aggregated[k] = aggregated.get(k, 0) + v

    total = sum(aggregated.values()) or 1
    return {k: round(v / total * 100, 1) for k, v in aggregated.items()}


@router.get("/time-stats")
async def time_stats(
    job_posting_id: UUID,
    current_user: CurrentUserDep,
    db: AsyncSession = Depends(get_db),
):
    """Average time-per-answer per question (identifies hard questions)."""
    if current_user.role not in ("employer", "admin"):
        raise HTTPException(403, "Employers only")

    await assert_job_owned_by_employer(db, job_posting_id, current_user)

    from app.models.models import CandidateAnswer, Question
    from sqlalchemy import func

    result = await db.execute(
        select(Question.text, Question.order_index,
               func.avg(CandidateAnswer.duration_secs).label("avg_time"),
               func.avg(CandidateAnswer.bert_score).label("avg_score"))
        .join(CandidateAnswer, CandidateAnswer.question_id == Question.id)
        .join(Interview, CandidateAnswer.interview_id == Interview.id)
        .where(Interview.job_posting_id == job_posting_id)
        .group_by(Question.id, Question.text, Question.order_index)
        .order_by(Question.order_index)
    )
    rows = result.all()
    return [{"question": r.text[:80], "order": r.order_index,
             "avg_time_secs": round(r.avg_time or 0, 1),
             "avg_score": round((r.avg_score or 0)*100, 1)} for r in rows]


@router.get("/percentile/{interview_id}")
async def candidate_percentile(
    interview_id: UUID,
    current_user: CurrentUserDep,
    db: AsyncSession = Depends(get_db),
):
    """Return a candidate's percentile rank within their cohort."""
    interview = await assert_interview_access(db, interview_id, current_user)

    all_scores_r = await db.execute(
        select(Interview.composite_score)
        .where(Interview.job_posting_id == interview.job_posting_id,
               Interview.composite_score.isnot(None))
    )
    all_scores = [s for (s,) in all_scores_r.all()]

    from app.services.interview.ranking import percentile_rank
    pct = percentile_rank(interview.composite_score or 0, all_scores)
    return {"interview_id": str(interview_id), "composite_score": interview.composite_score,
            "percentile": pct, "cohort_size": len(all_scores)}
