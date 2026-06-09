"""
Phase 4 & 10 — Media route
Handles: audio chunk upload → Whisper transcription
         video chunk upload → storage
         video playback signed URL
"""
import os
import aiofiles
from uuid import UUID
from fastapi import APIRouter, UploadFile, File, Depends, HTTPException, Query
from fastapi.responses import FileResponse
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select

from app.db.session import get_db
from app.models.models import Interview, CandidateAnswer
from app.core.security import CurrentUserDep
from app.core.ownership import assert_interview_access
from app.core.config import settings

router = APIRouter()


@router.post("/transcribe")
async def transcribe_audio_chunk(
    interview_id: str,
    question_id: str,
    file: UploadFile = File(...),
    current_user: CurrentUserDep = None,
    db: AsyncSession = Depends(get_db),
):
    await assert_interview_access(
        db, UUID(interview_id), current_user, require_in_progress=True
    )

    ct = file.content_type or "audio/webm"
    ext = ct.split("/")[-1].split(";")[0]
    audio_bytes = await file.read()

    os.makedirs(f"{settings.LOCAL_MEDIA_PATH}/audio", exist_ok=True)
    audio_filename = f"{interview_id}_{question_id}.{ext}"
    audio_path = f"{settings.LOCAL_MEDIA_PATH}/audio/{audio_filename}"
    async with aiofiles.open(audio_path, "wb") as f:
        await f.write(audio_bytes)

    try:
        from app.services.ai.speech_to_text import transcribe_bytes
        result = await transcribe_bytes(audio_bytes, ext)
        transcript = result["text"]
    except Exception:
        transcript = ""

    r = await db.execute(
        select(CandidateAnswer)
        .where(
            CandidateAnswer.interview_id == interview_id,
            CandidateAnswer.question_id == question_id,
        )
    )
    answer = r.scalar_one_or_none()
    if answer:
        answer.transcript = transcript
        answer.audio_url = f"/media/audio/{audio_filename}"
    else:
        answer = CandidateAnswer(
            interview_id=interview_id,
            question_id=question_id,
            transcript=transcript,
            audio_url=f"/media/audio/{audio_filename}",
        )
        db.add(answer)
    await db.flush()

    return {"transcript": transcript, "answer_id": str(answer.id)}


@router.post("/video-chunk")
async def upload_video_chunk(
    interview_id: str,
    chunk_index: int = Query(0),
    file: UploadFile = File(...),
    current_user: CurrentUserDep = None,
    db: AsyncSession = Depends(get_db),
):
    await assert_interview_access(
        db, UUID(interview_id), current_user, require_in_progress=True
    )

    os.makedirs(f"{settings.LOCAL_MEDIA_PATH}/video", exist_ok=True)
    video_path = f"{settings.LOCAL_MEDIA_PATH}/video/{interview_id}.webm"
    data = await file.read()
    async with aiofiles.open(video_path, "ab") as f:
        await f.write(data)
    return {"chunk_index": chunk_index, "bytes_written": len(data)}


@router.post("/video-finalize/{interview_id}")
async def finalize_video(
    interview_id: str,
    current_user: CurrentUserDep,
    db: AsyncSession = Depends(get_db),
):
    iv_id = UUID(interview_id)
    await assert_interview_access(
        db, iv_id, current_user, require_in_progress=True
    )

    video_path = f"{settings.LOCAL_MEDIA_PATH}/video/{interview_id}.webm"
    if not os.path.exists(video_path):
        raise HTTPException(404, "Video not found")

    size_bytes = os.path.getsize(video_path)
    r = await db.execute(select(Interview).where(Interview.id == iv_id))
    interview = r.scalar_one_or_none()
    if interview:
        interview.video_url = f"/media/video/{interview_id}.webm"

    return {"video_url": f"/media/video/{interview_id}.webm", "size_bytes": size_bytes}


@router.get("/video/{interview_id}")
async def get_video(
    interview_id: str,
    current_user: CurrentUserDep,
    db: AsyncSession = Depends(get_db),
):
    if current_user.role not in ("employer", "admin"):
        raise HTTPException(403, "Employers only")

    await assert_interview_access(db, UUID(interview_id), current_user)

    video_path = f"{settings.LOCAL_MEDIA_PATH}/video/{interview_id}.webm"
    if not os.path.exists(video_path):
        raise HTTPException(404, "Video not found")
    return FileResponse(video_path, media_type="video/webm")
