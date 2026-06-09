"""
Phase 5 — Scoring route
Accepts real-time answer submissions and proctor frame uploads.
"""
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from uuid import UUID
from datetime import datetime

from app.db.session import get_db
from app.models.models import CandidateAnswer, Question
from app.schemas.schemas import AnswerSubmit, ScoreResult
from app.core.security import CurrentUserDep
from app.core.ownership import assert_interview_access

router = APIRouter()


@router.post("/answer", response_model=ScoreResult)
async def submit_answer(
    body: AnswerSubmit,
    current_user: CurrentUserDep,
    db: AsyncSession = Depends(get_db),
):
    """Submit a transcribed answer; score live with calibrated BERT."""
    interview = await assert_interview_access(
        db, body.interview_id, current_user, require_in_progress=True
    )

    q_result = await db.execute(
        select(Question).where(Question.id == body.question_id)
    )
    question = q_result.scalar_one_or_none()
    if not question or str(question.job_posting_id) != str(interview.job_posting_id):
        raise HTTPException(404, "Question not found for this interview")

    bert_score = 0.0
    if body.transcript and question.expected_answer:
        from app.services.ai.bert_scorer import score_answer
        bert_score = await score_answer(body.transcript, question.expected_answer)

    confidence_avg = 0.5
    if body.emotion_data:
        ed = body.emotion_data
        total = sum(ed.values()) or 1
        confidence_avg = (ed.get("happy", 0) + ed.get("neutral", 0)) / total

    r = await db.execute(
        select(CandidateAnswer).where(
            CandidateAnswer.interview_id == body.interview_id,
            CandidateAnswer.question_id == body.question_id,
        )
    )
    answer = r.scalar_one_or_none()
    if answer:
        answer.transcript = body.transcript
        answer.duration_secs = body.duration_secs
        answer.bert_score = bert_score
        answer.emotion_data = body.emotion_data
        answer.confidence_avg = round(confidence_avg, 4)
    else:
        answer = CandidateAnswer(
            interview_id=body.interview_id,
            question_id=body.question_id,
            transcript=body.transcript,
            duration_secs=body.duration_secs,
            bert_score=bert_score,
            emotion_data=body.emotion_data,
            confidence_avg=round(confidence_avg, 4),
        )
        db.add(answer)

    # Live preview aligned with final ranking weights (neutral proctor assumed mid-interview)
    composite = round(
        (bert_score * 100 * 0.60) + (confidence_avg * 100 * 0.20) + (80.0 * 0.20),
        2,
    )
    return ScoreResult(
        bert_score=bert_score,
        confidence_avg=round(confidence_avg, 4),
        composite_score=composite,
    )


@router.post("/proctor-frame")
async def analyse_proctor_frame(
    interview_id: UUID,
    file: UploadFile = File(...),
    current_user: CurrentUserDep = None,
    db: AsyncSession = Depends(get_db),
):
    interview = await assert_interview_access(
        db, interview_id, current_user, require_in_progress=True
    )

    image_bytes = await file.read()

    from app.services.proctoring.detector import analyse_frame
    result = await analyse_frame(image_bytes)

    if result.flags:
        existing = interview.proctor_flags or []
        for flag in result.flags:
            existing.append({**flag, "timestamp": datetime.utcnow().isoformat()})
        interview.proctor_flags = existing

    return {
        "face_detected": result.face_detected,
        "face_count": result.face_count,
        "looking_away": result.looking_away,
        "gaze_direction": result.gaze_direction,
        "flags_added": len(result.flags),
    }


@router.post("/emotion-frame")
async def analyse_emotion_frame(
    interview_id: UUID,
    question_id: UUID,
    file: UploadFile = File(...),
    current_user: CurrentUserDep = None,
    db: AsyncSession = Depends(get_db),
):
    await assert_interview_access(
        db, interview_id, current_user, require_in_progress=True
    )

    image_bytes = await file.read()

    from app.services.ai.emotion_analyzer import analyse_emotion
    result = await analyse_emotion(image_bytes)

    r = await db.execute(
        select(CandidateAnswer).where(
            CandidateAnswer.interview_id == interview_id,
            CandidateAnswer.question_id == question_id,
        )
    )
    answer = r.scalar_one_or_none()
    if answer:
        # Merge emotion counts across frames for this question
        prev = answer.emotion_data or {}
        merged = dict(prev)
        for k, v in result.emotions.items():
            merged[k] = merged.get(k, 0) + v
        answer.emotion_data = merged
        total = sum(merged.values()) or 1
        answer.confidence_avg = round(
            (merged.get("happy", 0) + merged.get("neutral", 0)) / total, 4
        )
    else:
        answer = CandidateAnswer(
            interview_id=interview_id,
            question_id=question_id,
            emotion_data=result.emotions,
            confidence_avg=result.confidence_score,
        )
        db.add(answer)

    return {
        "dominant": result.dominant,
        "confidence_score": result.confidence_score,
        "emotions": result.emotions,
    }
