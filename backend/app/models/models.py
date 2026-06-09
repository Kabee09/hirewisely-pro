import uuid
from datetime import datetime
from sqlalchemy import (
    Column, String, Integer, Float, Boolean, DateTime,
    ForeignKey, Enum, JSON, Text, Index
)
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import relationship
import enum

from app.db.session import Base


# ── Enums ─────────────────────────────────────────────────

class UserRole(str, enum.Enum):
    CANDIDATE = "candidate"
    EMPLOYER  = "employer"
    ADMIN     = "admin"

class InterviewStatus(str, enum.Enum):
    NOT_SCHEDULED = "not_scheduled"
    SCHEDULED     = "scheduled"
    IN_PROGRESS   = "in_progress"
    COMPLETED     = "completed"
    REVIEWED      = "reviewed"

class CandidateDecision(str, enum.Enum):
    PENDING       = "pending"
    SHORTLISTED   = "shortlisted"
    SELECTED      = "selected"
    REJECTED      = "rejected"

class QuestionDifficulty(str, enum.Enum):
    EASY   = "easy"
    MEDIUM = "medium"
    HARD   = "hard"


def _enum_values(enum_cls):
    """Persist enum .value (e.g. 'medium') not .name ('MEDIUM') to PostgreSQL."""
    return [m.value for m in enum_cls]


# ── User ──────────────────────────────────────────────────

class User(Base):
    __tablename__ = "users"

    id            = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    email         = Column(String(255), unique=True, nullable=False, index=True)
    hashed_pw     = Column(String(255), nullable=False)
    role          = Column(Enum(UserRole, values_callable=_enum_values), nullable=False)
    is_active     = Column(Boolean, default=True)
    created_at    = Column(DateTime, default=datetime.utcnow)

    candidate_profile = relationship("CandidateProfile", back_populates="user", uselist=False)
    employer_profile  = relationship("EmployerProfile",  back_populates="user", uselist=False)


# ── Candidate ─────────────────────────────────────────────

class CandidateProfile(Base):
    __tablename__ = "candidate_profiles"

    id         = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id    = Column(UUID(as_uuid=True), ForeignKey("users.id"), unique=True)
    name       = Column(String(200))
    dob        = Column(String(20))
    gender     = Column(String(20))
    college    = Column(String(300))
    department = Column(String(200))
    cgpa       = Column(Float)
    batch      = Column(Integer)
    backlogs   = Column(Integer, default=0)
    resume_url = Column(String(500))

    user        = relationship("User", back_populates="candidate_profile")
    interviews  = relationship("Interview", back_populates="candidate")


# ── Employer ──────────────────────────────────────────────

class EmployerProfile(Base):
    __tablename__ = "employer_profiles"

    id           = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id      = Column(UUID(as_uuid=True), ForeignKey("users.id"), unique=True)
    company_name = Column(String(300))
    industry     = Column(String(200))
    logo_url     = Column(String(500))

    user         = relationship("User", back_populates="employer_profile")
    job_postings = relationship("JobPosting", back_populates="employer")


# ── Job posting ───────────────────────────────────────────

class JobPosting(Base):
    __tablename__ = "job_postings"

    id              = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    employer_id     = Column(UUID(as_uuid=True), ForeignKey("employer_profiles.id"))
    title           = Column(String(300), nullable=False)
    description     = Column(Text)
    jd_raw          = Column(Text)           # Original JD text for question gen
    domain          = Column(String(200))
    required_cgpa   = Column(Float, default=0.0)
    required_batch  = Column(Integer)
    num_questions   = Column(Integer, default=10)
    time_per_q_secs = Column(Integer, default=120)
    is_active       = Column(Boolean, default=True)
    created_at      = Column(DateTime, default=datetime.utcnow)

    employer    = relationship("EmployerProfile", back_populates="job_postings")
    questions   = relationship("Question", back_populates="job_posting")
    interviews  = relationship("Interview", back_populates="job_posting")


# ── Questions ─────────────────────────────────────────────

class Question(Base):
    __tablename__ = "questions"

    id              = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    job_posting_id  = Column(UUID(as_uuid=True), ForeignKey("job_postings.id"))
    text            = Column(Text, nullable=False)
    expected_answer = Column(Text)           # Used by BERT scorer
    difficulty      = Column(
        Enum(QuestionDifficulty, values_callable=_enum_values),
        default=QuestionDifficulty.MEDIUM,
    )
    domain_tag      = Column(String(100))
    order_index     = Column(Integer, default=0)

    job_posting = relationship("JobPosting", back_populates="questions")
    answers     = relationship("CandidateAnswer", back_populates="question")


# ── Interview session ─────────────────────────────────────

class Interview(Base):
    __tablename__ = "interviews"

    id                  = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    candidate_id        = Column(UUID(as_uuid=True), ForeignKey("candidate_profiles.id"))
    job_posting_id      = Column(UUID(as_uuid=True), ForeignKey("job_postings.id"))
    status              = Column(
        Enum(InterviewStatus, values_callable=_enum_values),
        default=InterviewStatus.NOT_SCHEDULED,
    )
    decision            = Column(
        Enum(CandidateDecision, values_callable=_enum_values),
        default=CandidateDecision.PENDING,
    )
    scheduled_at        = Column(DateTime)
    started_at          = Column(DateTime)
    completed_at        = Column(DateTime)

    # Composite scores (0–100)
    answer_score        = Column(Float)
    emotion_score       = Column(Float)
    proctoring_score    = Column(Float)   # 100 = clean, lower = flags raised
    composite_score     = Column(Float)

    # Proctoring flags
    proctor_flags       = Column(JSON, default=list)   # [{type, timestamp, severity}]

    # Video
    video_url           = Column(String(500))
    video_duration_secs = Column(Integer)

    created_at          = Column(DateTime, default=datetime.utcnow)

    candidate   = relationship("CandidateProfile", back_populates="interviews")
    job_posting = relationship("JobPosting", back_populates="interviews")
    answers     = relationship("CandidateAnswer", back_populates="interview")

    __table_args__ = (
        Index("ix_interview_candidate_job", "candidate_id", "job_posting_id"),
    )


# ── Candidate answers ─────────────────────────────────────

class CandidateAnswer(Base):
    __tablename__ = "candidate_answers"

    id              = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    interview_id    = Column(UUID(as_uuid=True), ForeignKey("interviews.id"))
    question_id     = Column(UUID(as_uuid=True), ForeignKey("questions.id"))
    transcript      = Column(Text)            # Whisper output
    audio_url       = Column(String(500))
    duration_secs   = Column(Float)

    # Per-answer scores
    bert_score      = Column(Float)           # 0–1 cosine similarity
    emotion_data    = Column(JSON)            # {happy, sad, angry, fearful, disgusted, surprised, neutral}
    confidence_avg  = Column(Float)           # derived from emotion
    time_taken_secs = Column(Float)

    created_at      = Column(DateTime, default=datetime.utcnow)

    interview = relationship("Interview", back_populates="answers")
    question  = relationship("Question",  back_populates="answers")
