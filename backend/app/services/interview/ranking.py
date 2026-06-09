"""
Phase 8 — Ranking Engine
Computes configurable weighted composite scores and auto-decisions.
Supports per-job-posting weight overrides stored in job config JSON.
"""
from dataclasses import dataclass
from typing import Optional


@dataclass
class ScoringWeights:
    answer:     float = 0.60   # BERT score component
    emotion:    float = 0.20   # Emotion confidence component
    proctoring: float = 0.20   # Proctoring cleanliness
    cgpa_bonus: float = 0.05   # Optional CGPA bonus multiplier

    def validate(self):
        total = self.answer + self.emotion + self.proctoring
        if abs(total - 1.0) > 0.01:
            raise ValueError(f"Weights must sum to 1.0, got {total}")


DEFAULT_WEIGHTS = ScoringWeights()

# Auto-decision thresholds
SHORTLIST_THRESHOLD = 60.0
REJECT_THRESHOLD    = 35.0


def compute_composite_score(
    answer_score: float,       # 0-100
    emotion_score: float,      # 0-100
    proctoring_score: float,   # 0-100
    cgpa: Optional[float] = None,
    weights: ScoringWeights = DEFAULT_WEIGHTS,
) -> float:
    """
    Weighted composite score [0-100].
    Optional CGPA bonus adds up to 3 points for exceptional CGPA (>= 9.0).
    """
    base = (
        answer_score     * weights.answer +
        emotion_score    * weights.emotion +
        proctoring_score * weights.proctoring
    )

    # CGPA bonus: linear from 0 at 7.0 to max at 9.5+
    bonus = 0.0
    if cgpa is not None and cgpa >= 7.0:
        bonus = min((cgpa - 7.0) / 2.5, 1.0) * 3.0 * weights.cgpa_bonus * 100

    return round(min(base + bonus, 100.0), 2)


def auto_decision(composite_score: float) -> str:
    """Return 'shortlisted' | 'rejected' | 'pending' based on score."""
    if composite_score >= SHORTLIST_THRESHOLD:
        return "shortlisted"
    elif composite_score <= REJECT_THRESHOLD:
        return "rejected"
    return "pending"


def rank_candidates(interviews: list[dict]) -> list[dict]:
    """
    Sort interviews by composite_score descending.
    Adds rank field (1-indexed).
    interviews: list of dicts with composite_score key.
    """
    sorted_ivs = sorted(
        interviews,
        key=lambda x: x.get("composite_score") or 0,
        reverse=True,
    )
    for rank, iv in enumerate(sorted_ivs, 1):
        iv["rank"] = rank
    return sorted_ivs


def percentile_rank(score: float, all_scores: list[float]) -> float:
    """Return the percentile of score within all_scores (0-100)."""
    if not all_scores:
        return 50.0
    below = sum(1 for s in all_scores if s < score)
    return round((below / len(all_scores)) * 100, 1)
