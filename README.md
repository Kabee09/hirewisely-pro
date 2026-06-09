# HireWisely Pro — Complete AI Interview Platform

> All 10 phases complete. Fully automated interviews with BERT scoring,
> emotion analysis, real-time proctoring, voice-to-text, LLM question
> generation, predictive rankings, analytics dashboard, and video playback.

---

## Quick start

```bash
cp .env.example .env      # add OPENAI_API_KEY (or GEMINI_API_KEY)
docker compose up --build
```

| Service       | URL                          |
|---------------|------------------------------|
| Frontend      | http://localhost:3000        |
| API + docs    | http://localhost:8000/docs   |
| Celery monitor| http://localhost:5555        |

---

## Tech stack

| Layer          | Technology                              |
|----------------|-----------------------------------------|
| Backend API    | FastAPI 0.111 + Python 3.11 (async)     |
| Task queue     | Celery 5 + Redis                        |
| Database       | PostgreSQL 16 + SQLAlchemy async        |
| Auth           | JWT access + refresh tokens             |
| Answer scoring | Sentence-Transformers BERT + cosine sim |
| Speech-to-text | OpenAI Whisper (local model)            |
| Emotion        | FER + MediaPipe Face Mesh               |
| Proctoring     | MediaPipe face detection + gaze         |
| Question gen   | OpenAI GPT-4o-mini / Gemini 1.5 Flash   |
| Rankings       | Configurable weighted composite scoring |
| Frontend       | React 18 + Vite + Framer Motion         |
| Video          | MediaRecorder API → chunked upload      |

---

## Architecture

```
Candidate ──► Interview Room ──► FastAPI ──► Celery AI Pipeline
                (WebRTC)         (async)     ├── Whisper STT
                                             ├── BERT scoring
                                             ├── FER emotion
                                             ├── MediaPipe proctor
                                             └── Ranking engine
                                                     │
Employer ◄─────────────────── Analytics + Rankings ◄─┘
```

---

## Composite score formula

```
Composite = BERT_score  × 0.60
           + Emotion_conf × 0.20
           + Proctor_score × 0.20
           + CGPA_bonus (up to +3 pts)

≥ 60 → auto-shortlisted   ≤ 35 → auto-rejected
```

---

## Complete file tree

```
hirewisely/
├── backend/
│   ├── app/
│   │   ├── main.py                      FastAPI entry + CORS
│   │   ├── worker.py                    Celery tasks (full AI pipeline)
│   │   ├── core/
│   │   │   ├── config.py                All env vars (pydantic-settings)
│   │   │   └── security.py             JWT + role guards + CurrentUser
│   │   ├── db/session.py               Async SQLAlchemy engine
│   │   ├── models/models.py            Full ORM schema (all tables)
│   │   ├── schemas/schemas.py          Pydantic shapes
│   │   ├── api/routes/
│   │   │   ├── auth.py                 Register/login/me/onboarding
│   │   │   ├── candidates.py           Profile + resume + list
│   │   │   ├── employers.py            Profile + jobs + logo
│   │   │   ├── interviews.py           Schedule/start/complete/flag
│   │   │   ├── questions.py            List/regenerate/delete
│   │   │   ├── scoring.py              BERT answer + proctor + emotion frames
│   │   │   ├── analytics.py            Summary/rankings/domain/emotion/time
│   │   │   └── media.py                Audio transcribe + video chunks + playback
│   │   └── services/
│   │       ├── ai/
│   │       │   ├── question_generator.py  LLM Q&A generation (OpenAI/Gemini)
│   │       │   ├── bert_scorer.py         Sentence-Transformers cosine scoring
│   │       │   ├── speech_to_text.py      Whisper transcription service
│   │       │   └── emotion_analyzer.py    FER emotion detection
│   │       ├── interview/
│   │       │   ├── eligibility.py         CGPA/batch/backlog checks
│   │       │   ├── onboarding.py          Step-by-step setup state machine
│   │       │   └── ranking.py             Weighted composite + auto-decision
│   │       └── proctoring/
│   │           └── detector.py            MediaPipe face + gaze detection
│   ├── alembic/                           DB migrations
│   ├── requirements.txt
│   └── Dockerfile
├── frontend/
│   └── src/
│       ├── App.jsx                        Complete SPA (all 10 phases, 1300 lines)
│       ├── main.jsx
│       ├── store/authStore.js             Zustand auth store
│       ├── lib/api.js                     Axios client + auto-refresh
│       └── hooks/
│           ├── useSTT.js                  Web Speech API hook
│           └── useProctor.js              Frame capture + tab-switch detection
├── infra/init.sql
├── docker-compose.yml
└── .env.example
```

---

## Phase summary

| Phase | What was built                                                |
|-------|---------------------------------------------------------------|
| 1     | FastAPI scaffold, React+Vite, PostgreSQL schema, Docker       |
| 2     | JWT auth, onboarding wizard, profile setup, eligibility       |
| 3     | LLM question generator (OpenAI/Gemini) with difficulty levels |
| 4     | Interview room, WebRTC camera, Web Speech API STT             |
| 5     | BERT answer scoring with calibration, async Celery pipeline   |
| 6     | MediaPipe face proctoring, gaze tracking, tab-switch alerts   |
| 7     | FER emotion analysis, per-question confidence scoring         |
| 8     | Weighted ranking engine, auto-shortlist/reject, CGPA bonus    |
| 9     | Analytics: domain breakdown, emotion trends, time stats       |
| 10    | Video chunked upload, playback with score overlay, employer UI|
