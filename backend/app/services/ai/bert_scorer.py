"""
Phase 5 — BERT Answer Scoring
Uses sentence-transformers to compute cosine similarity between
a candidate's answer and the expected model answer.
Includes calibration utilities for score normalization.
"""
import asyncio
from functools import lru_cache
from app.core.config import settings

_model = None


def _get_model():
    global _model
    if _model is None:
        from sentence_transformers import SentenceTransformer
        _model = SentenceTransformer(settings.BERT_MODEL)
    return _model


def score_answer_sync(candidate_answer: str, expected_answer: str) -> float:
    """
    Returns cosine similarity [0, 1].
    Applies a soft calibration: scores below 0.3 are penalized,
    scores above 0.85 are boosted to avoid ceiling effects.
    """
    if not candidate_answer.strip() or not expected_answer.strip():
        return 0.0

    from sklearn.metrics.pairwise import cosine_similarity
    import numpy as np

    model = _get_model()
    embeddings = model.encode([candidate_answer, expected_answer])
    raw_score = float(cosine_similarity([embeddings[0]], [embeddings[1]])[0][0])

    # Calibration curve: raw → calibrated
    if raw_score < 0.3:
        calibrated = raw_score * 0.5          # penalize very low similarity
    elif raw_score > 0.85:
        calibrated = 0.85 + (raw_score - 0.85) * 2   # reward near-perfect
    else:
        calibrated = raw_score

    return round(min(calibrated, 1.0), 4)


async def score_answer(candidate_answer: str, expected_answer: str) -> float:
    loop = asyncio.get_event_loop()
    return await loop.run_in_executor(None, score_answer_sync, candidate_answer, expected_answer)


def batch_score_sync(pairs: list[tuple[str, str]]) -> list[float]:
    """Score multiple (candidate, expected) pairs efficiently in one batch."""
    if not pairs:
        return []
    from sklearn.metrics.pairwise import cosine_similarity
    import numpy as np

    model = _get_model()
    texts = []
    for ca, ea in pairs:
        texts.append(ca)
        texts.append(ea)

    embeddings = model.encode(texts)
    scores = []
    for i in range(0, len(embeddings), 2):
        raw = float(cosine_similarity([embeddings[i]], [embeddings[i+1]])[0][0])
        scores.append(round(raw, 4))
    return scores
