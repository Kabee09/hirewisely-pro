from fastapi import APIRouter, Depends, HTTPException, BackgroundTasks
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from uuid import UUID

from app.db.session import get_db
from app.models.models import Question, JobPosting, QuestionDifficulty
from app.schemas.schemas import QuestionOut, QuestionWithAnswer
from app.core.security import CurrentUserDep
from app.core.ownership import assert_job_owned_by_employer

router = APIRouter()


@router.get("/", response_model=list[QuestionOut])
async def list_questions(
    job_posting_id: UUID,
    current_user: CurrentUserDep,
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(Question)
        .where(Question.job_posting_id == job_posting_id)
        .order_by(Question.order_index)
    )
    return result.scalars().all()


@router.get("/with-answers", response_model=list[QuestionWithAnswer])
async def list_questions_with_answers(
    job_posting_id: UUID,
    current_user: CurrentUserDep,
    db: AsyncSession = Depends(get_db),
):
    """Employer-only: includes expected answers for review."""
    if current_user.role not in ("employer", "admin"):
        raise HTTPException(403, "Employers only")
    result = await db.execute(
        select(Question)
        .where(Question.job_posting_id == job_posting_id)
        .order_by(Question.order_index)
    )
    return result.scalars().all()


@router.post("/regenerate/{job_posting_id}", status_code=202)
async def regenerate_questions(
    job_posting_id: UUID,
    background_tasks: BackgroundTasks,
    current_user: CurrentUserDep,
    db: AsyncSession = Depends(get_db),
):
    """Delete existing questions and re-generate from the JD."""
    if current_user.role not in ("employer", "admin"):
        raise HTTPException(403, "Employers only")

    job = await assert_job_owned_by_employer(db, job_posting_id, current_user)

    # Delete existing
    existing = await db.execute(select(Question).where(Question.job_posting_id == job_posting_id))
    for q in existing.scalars().all():
        await db.delete(q)
    await db.flush()

    # Fire Celery task
    from app.worker import generate_questions_task
    generate_questions_task.delay(str(job_posting_id))

    return {"message": "Regeneration started", "job_posting_id": str(job_posting_id)}


@router.delete("/{question_id}", status_code=204)
async def delete_question(
    question_id: UUID,
    current_user: CurrentUserDep,
    db: AsyncSession = Depends(get_db),
):
    if current_user.role not in ("employer", "admin"):
        raise HTTPException(403, "Employers only")
    result = await db.execute(select(Question).where(Question.id == question_id))
    q = result.scalar_one_or_none()
    if not q:
        raise HTTPException(404, "Question not found")
    await db.delete(q)
