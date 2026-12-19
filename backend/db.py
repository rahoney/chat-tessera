"""SQLite persistence for conversations and messages."""

from __future__ import annotations

import json
import os
import sqlite3
import time
import uuid
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path
from typing import Any

DB_PATH = Path(os.environ.get("CHAT_DB_PATH", Path(__file__).parent / "chat.db"))

SCHEMA = """
CREATE TABLE IF NOT EXISTS conversations (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    model TEXT NOT NULL,
    effort TEXT NOT NULL,
    created_at REAL NOT NULL,
    updated_at REAL NOT NULL
);
CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    role TEXT NOT NULL,
    content TEXT NOT NULL,
    events TEXT NOT NULL DEFAULT '[]',
    created_at REAL NOT NULL
);
CREATE TABLE IF NOT EXISTS providers (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    base_url TEXT NOT NULL,
    models TEXT NOT NULL,
    position INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_messages_conv ON messages(conversation_id, id);
"""


@contextmanager
def connect() -> Iterator[sqlite3.Connection]:
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    try:
        yield conn
        conn.commit()
    finally:
        conn.close()


def init_db() -> None:
    with connect() as conn:
        conn.executescript(SCHEMA)
        cols = {r["name"] for r in conn.execute("PRAGMA table_info(messages)").fetchall()}
        if "events" not in cols:
            conn.execute("ALTER TABLE messages ADD COLUMN events TEXT NOT NULL DEFAULT '[]'")


def _row(row: sqlite3.Row | None) -> dict[str, Any] | None:
    return dict(row) if row else None


def create_conversation(model: str, effort: str, title: str = "새 대화") -> dict[str, Any]:
    now = time.time()
    conv_id = uuid.uuid4().hex
    with connect() as conn:
        conn.execute(
            "INSERT INTO conversations (id, title, model, effort, created_at, updated_at)"
            " VALUES (?, ?, ?, ?, ?, ?)",
            (conv_id, title, model, effort, now, now),
        )
    conv = get_conversation(conv_id)
    if conv is None:
        raise RuntimeError("inserted conversation missing")
    return conv


def list_conversations() -> list[dict[str, Any]]:
    with connect() as conn:
        rows = conn.execute("SELECT * FROM conversations ORDER BY updated_at DESC").fetchall()
    return [dict(r) for r in rows]


def get_conversation(conv_id: str) -> dict[str, Any] | None:
    with connect() as conn:
        return _row(conn.execute("SELECT * FROM conversations WHERE id = ?", (conv_id,)).fetchone())


def get_messages(conv_id: str) -> list[dict[str, Any]]:
    with connect() as conn:
        rows = conn.execute(
            "SELECT id, role, content, events, created_at FROM messages WHERE conversation_id = ?"
            " ORDER BY id",
            (conv_id,),
        ).fetchall()
    out: list[dict[str, Any]] = []
    for r in rows:
        item = dict(r)
        try:
            item["events"] = json.loads(item["events"]) if item["events"] else []
        except json.JSONDecodeError:
            item["events"] = []
        out.append(item)
    return out


def add_message(
    conv_id: str,
    role: str,
    content: str,
    events: list[dict[str, Any]] | None = None,
) -> None:
    now = time.time()
    raw_events = json.dumps(events or [], ensure_ascii=False)
    with connect() as conn:
        conn.execute(
            "INSERT INTO messages (conversation_id, role, content, events, created_at)"
            " VALUES (?, ?, ?, ?, ?)",
            (conv_id, role, content, raw_events, now),
        )
        conn.execute("UPDATE conversations SET updated_at = ? WHERE id = ?", (now, conv_id))


def update_conversation(conv_id: str, **fields: str) -> dict[str, Any] | None:
    allowed = {k: v for k, v in fields.items() if k in {"title", "model", "effort"}}
    if allowed:
        sets = ", ".join(f"{k} = ?" for k in allowed)  # keys are whitelisted above
        with connect() as conn:
            conn.execute(
                f"UPDATE conversations SET {sets} WHERE id = ?",  # nosec B608
                (*allowed.values(), conv_id),
            )
    return get_conversation(conv_id)


def delete_conversation(conv_id: str) -> bool:
    with connect() as conn:
        cur = conn.execute("DELETE FROM conversations WHERE id = ?", (conv_id,))
        return cur.rowcount > 0
