from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from sqlalchemy import text

from app.core.config import settings
from app.db.session import engine, Base
from app.api.routes import auth, candidates, employers, interviews, questions, scoring, analytics, media


async def _migrate_legacy_enums(conn):
    """Rename uppercase userrole labels left from older SQLAlchemy inserts."""
    fix_sql = Path(__file__).resolve().parents[2] / "infra" / "fix_enums.sql"
    if fix_sql.exists():
        await conn.execute(text(fix_sql.read_text()))


@asynccontextmanager
async def lifespan(app: FastAPI):
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
        try:
            await _migrate_legacy_enums(conn)
        except Exception:
            pass  # already migrated or fresh DB
    yield
    # Shutdown
    await engine.dispose()


app = FastAPI(
    title="HireWisely Pro API",
    description="AI-automated interview platform",
    version="2.0.0",
    lifespan=lifespan,
)

# ── CORS ─────────────────────────────────────────────────
app.add_middleware(
    CORSMiddleware,
    allow_origins=[settings.FRONTEND_URL, "http://localhost:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ── Static media ──────────────────────────────────────────
app.mount("/media", StaticFiles(directory=settings.LOCAL_MEDIA_PATH), name="media")

# ── Routers ───────────────────────────────────────────────
app.include_router(auth.router,        prefix="/api/auth",        tags=["Auth"])
app.include_router(candidates.router,  prefix="/api/candidates",  tags=["Candidates"])
app.include_router(employers.router,   prefix="/api/employers",   tags=["Employers"])
app.include_router(interviews.router,  prefix="/api/interviews",  tags=["Interviews"])
app.include_router(questions.router,   prefix="/api/questions",   tags=["Questions"])
app.include_router(scoring.router,     prefix="/api/scoring",     tags=["Scoring"])
app.include_router(analytics.router,   prefix="/api/analytics",   tags=["Analytics"])
app.include_router(media.router,       prefix="/api/media",       tags=["Media"])


@app.get("/health")
async def health():
    return {"status": "ok", "version": "2.0.0"}
