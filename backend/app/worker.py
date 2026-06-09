from celery import Celery
from app.core.config import settings

celery_app = Celery(
    "hirewisely",
    broker=settings.CELERY_BROKER_URL,
    backend=settings.CELERY_RESULT_BACKEND,
)

celery_app.conf.update(
    task_serializer="json",
    result_serializer="json",
    accept_content=["json"],
    timezone="UTC",
    enable_utc=True,
    task_routes={
        "app.worker.score_interview_task": {"queue": "ai"},
        "app.worker.generate_questions_task": {"queue": "ai"},
    },
)


@celery_app.task(name="app.worker.score_interview_task", bind=True, max_retries=3)
def score_interview_task(self, interview_id: str):
    """
    Aggregate per-answer scores saved during the interview and compute
    final composite ranking (60/20/20 + CGPA bonus).
    """
    import asyncio
    import numpy as np
    from sqlalchemy.ext.asyncio import create_async_engine, AsyncSession, async_sessionmaker
    from sqlalchemy import select
    from app.models.models import Interview, CandidateAnswer, CandidateProfile, CandidateDecision
    from app.services.interview.ranking import compute_composite_score, auto_decision

    async def _run():
        engine = create_async_engine(settings.DATABASE_URL)
        Session = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)

        async with Session() as db:
            result = await db.execute(
                select(Interview).where(Interview.id == interview_id)
            )
            interview = result.scalar_one_or_none()
            if not interview:
                return

            answers_result = await db.execute(
                select(CandidateAnswer).where(CandidateAnswer.interview_id == interview_id)
            )
            answers = answers_result.scalars().all()

            # Proctoring score from flags
            flags = interview.proctor_flags or []
            severity_map = {"low": 5, "medium": 15, "high": 30}
            deductions = sum(severity_map.get(f.get("severity", "low"), 5) for f in flags)
            proctor_score = max(0.0, 100.0 - deductions)

            # Aggregate answer scores (BERT saved live during interview)
            bert_scores = [a.bert_score for a in answers if a.bert_score is not None]
            avg_bert = float(np.mean(bert_scores)) * 100 if bert_scores else 0.0

            # Aggregate emotion confidence from per-answer data
            emotion_scores = []
            for answer in answers:
                if answer.confidence_avg is not None:
                    emotion_scores.append(answer.confidence_avg)
                elif answer.emotion_data:
                    ed = answer.emotion_data
                    confidence = (ed.get("happy", 0) + ed.get("neutral", 0)) / max(sum(ed.values()), 1)
                    emotion_scores.append(confidence)

            avg_emotion = float(np.mean(emotion_scores)) * 100 if emotion_scores else 50.0

            cand_r = await db.execute(
                select(CandidateProfile).where(CandidateProfile.id == interview.candidate_id)
            )
            cand = cand_r.scalar_one_or_none()
            cgpa = cand.cgpa if cand else None

            composite = compute_composite_score(
                answer_score=avg_bert,
                emotion_score=avg_emotion,
                proctoring_score=proctor_score,
                cgpa=cgpa,
            )
            decision_str = auto_decision(composite)

            interview.answer_score = round(avg_bert, 2)
            interview.emotion_score = round(avg_emotion, 2)
            interview.proctoring_score = round(proctor_score, 2)
            interview.composite_score = composite
            interview.decision = CandidateDecision(decision_str)

            await db.commit()
        await engine.dispose()

    try:
        asyncio.run(_run())
    except Exception as exc:
        raise self.retry(exc=exc, countdown=60)


@celery_app.task(name="app.worker.generate_questions_task")
def generate_questions_task(job_posting_id: str):
    """LLM-based question generation from JD text via question_generator service."""
    import asyncio
    from sqlalchemy.ext.asyncio import create_async_engine, AsyncSession, async_sessionmaker
    from sqlalchemy import select
    from app.models.models import JobPosting, Question, QuestionDifficulty
    from app.services.ai.question_generator import generate_questions_from_jd

    async def _run():
        engine = create_async_engine(settings.DATABASE_URL)
        Session = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)

        async with Session() as db:
            result = await db.execute(
                select(JobPosting).where(JobPosting.id == job_posting_id)
            )
            job = result.scalar_one_or_none()
            if not job or not job.jd_raw:
                return

            generated = await generate_questions_from_jd(
                jd_text=job.jd_raw,
                num_questions=job.num_questions,
                domain=job.domain or "general",
            )

            for idx, q in enumerate(generated):
                try:
                    diff = QuestionDifficulty(str(q.difficulty).lower())
                except ValueError:
                    diff = QuestionDifficulty.MEDIUM
                question = Question(
                    job_posting_id=job.id,
                    text=q.text,
                    expected_answer=q.expected_answer,
                    difficulty=diff,
                    domain_tag=q.domain_tag,
                    order_index=idx,
                )
                db.add(question)

            await db.commit()
        await engine.dispose()

    asyncio.run(_run())
