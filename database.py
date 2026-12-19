import os
from pathlib import Path
import sqlite3
from typing import Any

DB_PATH = Path(os.getenv("DB_PATH", str(Path(__file__).resolve().parent / "f1_leaderboard.db")))


def get_connection() -> sqlite3.Connection:
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_db() -> None:
    with get_connection() as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS leaderboard (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                player_name TEXT NOT NULL,
                track_name TEXT NOT NULL,
                best_lap_ms INTEGER NOT NULL,
                total_time_ms INTEGER NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
            """
        )
        conn.execute(
            """
            CREATE INDEX IF NOT EXISTS idx_leaderboard_track_best
            ON leaderboard (track_name, best_lap_ms ASC, total_time_ms ASC)
            """
        )
        conn.commit()


def get_leaderboard(track_name: str, limit: int = 10) -> list[dict[str, Any]]:
    normalized = track_name.strip().lower()
    with get_connection() as conn:
        rows = conn.execute(
            """
            SELECT id, player_name, track_name, best_lap_ms, total_time_ms, created_at
            FROM leaderboard
            WHERE track_name = ?
            ORDER BY best_lap_ms ASC, total_time_ms ASC
            LIMIT ?
            """,
            (normalized, limit),
        ).fetchall()
    return [dict(row) for row in rows]


def add_score(
    player_name: str,
    track_name: str,
    best_lap_ms: int,
    total_time_ms: int,
) -> dict[str, Any]:
    clean_name = player_name.strip()
    normalized_track = track_name.strip().lower()
    with get_connection() as conn:
        cursor = conn.execute(
            """
            INSERT INTO leaderboard (player_name, track_name, best_lap_ms, total_time_ms)
            VALUES (?, ?, ?, ?)
            """,
            (clean_name, normalized_track, best_lap_ms, total_time_ms),
        )
        entry_id = cursor.lastrowid
        row = conn.execute(
            """
            SELECT id, player_name, track_name, best_lap_ms, total_time_ms, created_at
            FROM leaderboard
            WHERE id = ?
            """,
            (entry_id,),
        ).fetchone()
        conn.commit()
    return dict(row) if row else {}
