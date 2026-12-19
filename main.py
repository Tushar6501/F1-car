from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any

from fastapi import FastAPI, HTTPException, status
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field, field_validator

from database import add_score, get_leaderboard, init_db

BASE_DIR = Path(__file__).resolve().parent
STATIC_DIR = BASE_DIR / "static"

VALID_TRACKS = {"monza", "monaco", "silverstone"}


class ScoreSubmission(BaseModel):
    player_name: str = Field(..., min_length=1, max_length=24)
    track_name: str = Field(..., min_length=1, max_length=32)
    best_lap_ms: int = Field(..., gt=0, le=3_600_000)
    total_time_ms: int = Field(..., gt=0, le=10_800_000)

    @field_validator("player_name")
    @classmethod
    def validate_player_name(cls, value: str) -> str:
        cleaned = " ".join(value.strip().split())
        if not cleaned:
            raise ValueError("Player name cannot be empty.")
        return cleaned

    @field_validator("track_name")
    @classmethod
    def validate_track_name(cls, value: str) -> str:
        normalized = value.strip().lower()
        if normalized not in VALID_TRACKS:
            raise ValueError(f"Unknown track '{value}'.")
        return normalized


@asynccontextmanager
async def lifespan(_: FastAPI):
    init_db()
    yield


app = FastAPI(title="APEX GP — 2D F1 Racing API", lifespan=lifespan)

app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")


@app.get("/", include_in_schema=False)
async def serve_index() -> FileResponse:
    return FileResponse(STATIC_DIR / "index.html")


@app.get("/api/leaderboard/{track_name}")
async def read_leaderboard(track_name: str) -> list[dict[str, Any]]:
    normalized = track_name.strip().lower()
    if normalized not in VALID_TRACKS:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Track '{track_name}' not found.",
        )
    return get_leaderboard(normalized, limit=10)


@app.post("/api/leaderboard", status_code=status.HTTP_201_CREATED)
async def create_leaderboard_entry(submission: ScoreSubmission) -> dict[str, Any]:
    saved = add_score(
        player_name=submission.player_name,
        track_name=submission.track_name,
        best_lap_ms=submission.best_lap_ms,
        total_time_ms=submission.total_time_ms,
    )
    return saved
