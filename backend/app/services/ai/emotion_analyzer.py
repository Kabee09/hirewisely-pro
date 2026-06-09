"""
Phase 7 — Emotion Analysis Service
Analyses a face crop (or full frame) using the FER library.
Returns per-emotion probabilities and a derived confidence score.
"""
import asyncio
from dataclasses import dataclass, field
from typing import Optional


EMOTIONS = ["angry", "disgust", "fear", "happy", "sad", "surprise", "neutral"]


@dataclass
class EmotionResult:
    emotions: dict[str, float]     # {emotion: probability 0-1}
    dominant: str
    confidence_score: float         # derived positive confidence 0-1
    raw_score: Optional[float] = None


def analyse_emotion_sync(image_bytes: bytes) -> EmotionResult:
    """
    Run FER on a frame. Returns EmotionResult.
    Falls back to neutral defaults if FER is unavailable.
    """
    try:
        import cv2
        import numpy as np
        from fer import FER

        nparr = np.frombuffer(image_bytes, np.uint8)
        frame = cv2.imdecode(nparr, cv2.IMREAD_COLOR)

        detector = FER(mtcnn=False)
        results  = detector.detect_emotions(frame)

        if not results:
            return _neutral_result()

        # Use the first (most prominent) face
        emotions_raw = results[0]["emotions"]
        total = sum(emotions_raw.values()) or 1
        emotions = {k: round(v / total, 4) for k, v in emotions_raw.items()}
        dominant  = max(emotions, key=emotions.get)

        # Confidence = (happy + neutral) / total → proxy for interview composure
        confidence = (emotions.get("happy", 0) + emotions.get("neutral", 0))

        return EmotionResult(
            emotions=emotions,
            dominant=dominant,
            confidence_score=round(confidence, 4),
        )

    except ImportError:
        return _neutral_result()
    except Exception:
        return _neutral_result()


def _neutral_result() -> EmotionResult:
    return EmotionResult(
        emotions={"neutral": 1.0, "happy": 0.0, "sad": 0.0,
                  "angry": 0.0, "fear": 0.0, "surprise": 0.0, "disgust": 0.0},
        dominant="neutral",
        confidence_score=0.7,
    )


async def analyse_emotion(image_bytes: bytes) -> EmotionResult:
    loop = asyncio.get_event_loop()
    return await loop.run_in_executor(None, analyse_emotion_sync, image_bytes)


def aggregate_emotion_results(results: list[EmotionResult]) -> dict:
    """
    Average emotion scores across multiple frames.
    Returns {emotion: avg_probability, confidence_avg, dominant_overall}
    """
    if not results:
        return _neutral_result().emotions | {"confidence_avg": 0.7, "dominant": "neutral"}

    avg = {e: 0.0 for e in EMOTIONS}
    for r in results:
        for e in EMOTIONS:
            avg[e] += r.emotions.get(e, 0)

    n = len(results)
    avg = {k: round(v / n, 4) for k, v in avg.items()}
    confidence_avg = round(sum(r.confidence_score for r in results) / n, 4)
    dominant = max(avg, key=avg.get)

    return avg | {"confidence_avg": confidence_avg, "dominant": dominant}
