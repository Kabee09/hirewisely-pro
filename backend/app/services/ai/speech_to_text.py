"""
Phase 4 — Speech-to-Text Service (Whisper)
Accepts audio file path or bytes, returns transcript + word timestamps.
"""
import os, tempfile, asyncio
from pathlib import Path
from app.core.config import settings

_whisper_model = None   # lazy-loaded singleton


def _get_model():
    global _whisper_model
    if _whisper_model is None:
        import whisper
        _whisper_model = whisper.load_model(settings.WHISPER_MODEL)
    return _whisper_model


async def transcribe_audio(audio_path: str) -> dict:
    """
    Transcribe an audio file using Whisper.
    Returns: { text, language, segments: [{start, end, text}] }
    """
    loop = asyncio.get_event_loop()
    result = await loop.run_in_executor(None, _transcribe_sync, audio_path)
    return result


def _transcribe_sync(audio_path: str) -> dict:
    model = _get_model()
    result = model.transcribe(audio_path, word_timestamps=True, fp16=False)
    return {
        "text":     result["text"].strip(),
        "language": result.get("language", "en"),
        "segments": [
            {"start": s["start"], "end": s["end"], "text": s["text"]}
            for s in result.get("segments", [])
        ],
    }


async def transcribe_bytes(audio_bytes: bytes, ext: str = "webm") -> dict:
    """Write bytes to a temp file and transcribe."""
    with tempfile.NamedTemporaryFile(suffix=f".{ext}", delete=False) as f:
        f.write(audio_bytes)
        tmp_path = f.name
    try:
        return await transcribe_audio(tmp_path)
    finally:
        os.unlink(tmp_path)
