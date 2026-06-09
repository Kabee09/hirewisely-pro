from pydantic import BaseModel, EmailStr, Field
from typing import Optional, List
from uuid import UUID
from datetime import datetime
from app.models.models import UserRole, InterviewStatus, CandidateDecision, QuestionDifficulty


# ── Auth ──────────────────────────────────────────────────

class RegisterRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8)
    role: UserRole

class LoginRequest(BaseModel):
    email: EmailStr
    password: str

class TokenResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    role: UserRole


# ── Profiles ──────────────────────────────────────────────

class CandidateProfileCreate(BaseModel):
    name: str
    dob: str
    gender: str
    college: str
    department: str
    cgpa: float = Field(ge=0, le=10)
    batch: int
    backlogs: int = 0

class CandidateProfileOut(CandidateProfileCreate):
    id: UUID
    user_id: UUID
    resume_url: Optional[str] = None
    class Config:
        from_attributes = True

class EmployerProfileCreate(BaseModel):
    company_name: str
    industry: str

class EmployerProfileOut(EmployerProfileCreate):
    id: UUID
    user_id: UUID
    logo_url: Optional[str] = None
    class Config:
        from_attributes = True


# ── Job posting ───────────────────────────────────────────

class JobPostingCreate(BaseModel):
    title: str
    description: Optional[str] = None
    jd_raw: str                       # Raw JD text → fed to LLM
    domain: Optional[str] = None
    required_cgpa: float = 0.0
    required_batch: Optional[int] = None
    num_questions: int = Field(default=10, ge=3, le=30)
    time_per_q_secs: int = Field(default=120, ge=30, le=600)

class JobPostingOut(JobPostingCreate):
    id: UUID
    is_active: bool
    created_at: datetime
    class Config:
        from_attributes = True


# ── Questions ─────────────────────────────────────────────

class QuestionOut(BaseModel):
    id: UUID
    text: str
    difficulty: QuestionDifficulty
    domain_tag: Optional[str]
    order_index: int
    class Config:
        from_attributes = True

class QuestionWithAnswer(QuestionOut):
    expected_answer: Optional[str]


# ── Interview ─────────────────────────────────────────────

class InterviewSchedule(BaseModel):
    candidate_id: UUID
    job_posting_id: UUID
    scheduled_at: Optional[datetime] = None

class InterviewOut(BaseModel):
    id: UUID
    candidate_id: UUID
    job_posting_id: UUID
    status: InterviewStatus
    decision: CandidateDecision
    scheduled_at: Optional[datetime]
    started_at: Optional[datetime]
    completed_at: Optional[datetime]
    answer_score: Optional[float]
    emotion_score: Optional[float]
    proctoring_score: Optional[float]
    composite_score: Optional[float]
    proctor_flags: Optional[list]
    video_url: Optional[str]
    created_at: datetime
    class Config:
        from_attributes = True


class InterviewDetailOut(InterviewOut):
    """Employer view — interview joined with candidate + job metadata."""
    candidate_name: str
    candidate_college: str
    candidate_department: str
    candidate_cgpa: float
    candidate_batch: int
    job_title: str


# ── Answer submission ─────────────────────────────────────

class AnswerSubmit(BaseModel):
    interview_id: UUID
    question_id: UUID
    transcript: str
    duration_secs: float
    emotion_data: Optional[dict] = None


# ── Scoring ───────────────────────────────────────────────

class ScoreResult(BaseModel):
    bert_score: float
    confidence_avg: float
    composite_score: float


# ── Analytics ─────────────────────────────────────────────

class CandidateRankEntry(BaseModel):
    interview_id: UUID
    candidate_id: UUID
    name: str
    college: str
    cgpa: float
    composite_score: float
    answer_score: float
    emotion_score: float
    proctoring_score: float
    decision: CandidateDecision

class AnalyticsSummary(BaseModel):
    total_candidates: int
    completed_interviews: int
    avg_composite_score: float
    shortlisted: int
    score_distribution: dict   # buckets: {0-20, 20-40, ...}
    top_domains: List[str]
