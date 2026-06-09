"""
Eligibility service
Determines whether a candidate meets a job posting's requirements.
Used before scheduling interviews and in the candidate listing filter.
"""
from dataclasses import dataclass
from typing import Optional

from app.models.models import CandidateProfile, JobPosting


@dataclass
class EligibilityResult:
    eligible: bool
    reasons: list[str]   # human-readable failures; empty if eligible


def check_eligibility(
    candidate: CandidateProfile,
    job: JobPosting,
) -> EligibilityResult:
    """
    Run all eligibility checks for a candidate against a job posting.
    Returns EligibilityResult with eligible=True when every check passes.
    """
    reasons: list[str] = []

    # CGPA check
    if job.required_cgpa and job.required_cgpa > 0:
        if candidate.cgpa is None or candidate.cgpa < job.required_cgpa:
            reasons.append(
                f"CGPA {candidate.cgpa or 0:.1f} is below the required {job.required_cgpa:.1f}"
            )

    # Batch / graduation year check
    if job.required_batch:
        if candidate.batch != job.required_batch:
            reasons.append(
                f"Batch {candidate.batch} does not match required batch {job.required_batch}"
            )

    # No active backlogs (common requirement in campus hiring)
    if candidate.backlogs and candidate.backlogs > 0:
        reasons.append(f"Candidate has {candidate.backlogs} active backlog(s)")

    return EligibilityResult(eligible=len(reasons) == 0, reasons=reasons)


def filter_eligible_candidates(
    candidates: list[CandidateProfile],
    job: JobPosting,
) -> tuple[list[CandidateProfile], dict[str, list[str]]]:
    """
    Filter a list of candidates to those eligible for a job.

    Returns:
        eligible_candidates: list of passing CandidateProfile objects
        ineligible_map: {candidate_id: [reason, ...]} for those who failed
    """
    eligible   = []
    ineligible = {}

    for c in candidates:
        result = check_eligibility(c, job)
        if result.eligible:
            eligible.append(c)
        else:
            ineligible[str(c.id)] = result.reasons

    return eligible, ineligible
