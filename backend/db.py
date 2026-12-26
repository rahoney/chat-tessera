"""SQLite persistence for conversations and messages."""

from __future__ import annotations

import json
import os
import re
import sqlite3
import time
import unicodedata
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
CREATE TABLE IF NOT EXISTS chat_groups (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    color INTEGER NOT NULL DEFAULT 0,
    instructions TEXT NOT NULL DEFAULT '',
    created_at REAL NOT NULL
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
        cols = {r["name"] for r in conn.execute("PRAGMA table_info(conversations)").fetchall()}
        if "group_id" not in cols:
            conn.execute("ALTER TABLE conversations ADD COLUMN group_id TEXT")


def _row(row: sqlite3.Row | None) -> dict[str, Any] | None:
    return dict(row) if row else None


def create_conversation(
    model: str, effort: str, title: str = "새 대화", group_id: str | None = None
) -> dict[str, Any]:
    now = time.time()
    conv_id = uuid.uuid4().hex
    with connect() as conn:
        conn.execute(
            "INSERT INTO conversations (id, title, model, effort, created_at, updated_at, group_id)"
            " VALUES (?, ?, ?, ?, ?, ?, ?)",
            (conv_id, title, model, effort, now, now, group_id),
        )
    conv = get_conversation(conv_id)
    if conv is None:
        raise RuntimeError("inserted conversation missing")
    return conv


def list_conversations() -> list[dict[str, Any]]:
    with connect() as conn:
        rows = conn.execute("SELECT * FROM conversations ORDER BY updated_at DESC").fetchall()
    return [dict(r) for r in rows]


# The same characters as SEPARATORS in frontend/src/lib/search.ts.
_SEPARATORS = re.compile(r"""[\s\-_.,:;·/~'"()\[\]]+""")


def _squash(text: str) -> str:
    return _SEPARATORS.sub("", unicodedata.normalize("NFC", text).lower())


def search_messages(query: str) -> list[str]:
    """Ids of the conversations with the query in a message, ignoring case and spacing."""
    q = _squash(query)
    if len(q) < 2:  # a single letter is in nearly every conversation
        return []
    with connect() as conn:
        conn.create_function("squash", 1, _squash, deterministic=True)
        rows = conn.execute(
            "SELECT id FROM conversations c WHERE EXISTS (SELECT 1 FROM messages m"
            " WHERE m.conversation_id = c.id AND instr(squash(m.content), ?) > 0)"
            " ORDER BY updated_at DESC",
            (q,),
        ).fetchall()
    return [r["id"] for r in rows]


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
) -> int:
    now = time.time()
    raw_events = json.dumps(events or [], ensure_ascii=False)
    with connect() as conn:
        cur = conn.execute(
            "INSERT INTO messages (conversation_id, role, content, events, created_at)"
            " VALUES (?, ?, ?, ?, ?)",
            (conv_id, role, content, raw_events, now),
        )
        conn.execute("UPDATE conversations SET updated_at = ? WHERE id = ?", (now, conv_id))
    return int(cur.lastrowid or 0)


def delete_messages_from(conv_id: str, message_id: int) -> None:
    """Drop ``message_id`` and everything after it (used when a question is edited)."""
    with connect() as conn:
        conn.execute(
            "DELETE FROM messages WHERE conversation_id = ? AND id >= ?", (conv_id, message_id)
        )


def copy_conversation(conv_id: str, title: str) -> str:
    """Duplicate a conversation with its messages; returns the id of the copy."""
    new_id = uuid.uuid4().hex
    with connect() as conn:
        conn.execute(
            "INSERT INTO conversations (id, title, model, effort, created_at, updated_at, group_id)"
            " SELECT ?, ?, model, effort, created_at, updated_at, group_id"
            " FROM conversations WHERE id = ?",
            (new_id, title, conv_id),
        )
        conn.execute(
            "INSERT INTO messages (conversation_id, role, content, events, created_at)"
            " SELECT ?, role, content, events, created_at"
            " FROM messages WHERE conversation_id = ? ORDER BY id",
            (new_id, conv_id),
        )
    return new_id


def set_group(conv_id: str, group_id: str | None) -> None:
    with connect() as conn:
        conn.execute("UPDATE conversations SET group_id = ? WHERE id = ?", (group_id, conv_id))


# ---- groups -----------------------------------------------------------------


def list_groups() -> list[dict[str, Any]]:
    with connect() as conn:
        rows = conn.execute("SELECT * FROM chat_groups ORDER BY created_at").fetchall()
    return [dict(r) for r in rows]


def get_group(group_id: str) -> dict[str, Any] | None:
    with connect() as conn:
        return _row(conn.execute("SELECT * FROM chat_groups WHERE id = ?", (group_id,)).fetchone())


def create_group(
    name: str, color: int, instructions: str, conversation_ids: list[str]
) -> dict[str, Any]:
    group = {
        "id": uuid.uuid4().hex,
        "name": name,
        "color": color,
        "instructions": instructions,
        "created_at": time.time(),
    }
    with connect() as conn:
        conn.execute(
            "INSERT INTO chat_groups (id, name, color, instructions, created_at)"
            " VALUES (:id, :name, :color, :instructions, :created_at)",
            group,
        )
        conn.executemany(
            "UPDATE conversations SET group_id = ? WHERE id = ?",
            [(group["id"], c) for c in conversation_ids],
        )
    return group


def update_group(group_id: str, name: str, color: int, instructions: str) -> dict[str, Any] | None:
    with connect() as conn:
        conn.execute(
            "UPDATE chat_groups SET name = ?, color = ?, instructions = ? WHERE id = ?",
            (name, color, instructions, group_id),
        )
    return get_group(group_id)


def delete_group(group_id: str) -> bool:
    """Remove the group only; its conversations stay, without a group."""
    with connect() as conn:
        conn.execute("UPDATE conversations SET group_id = NULL WHERE group_id = ?", (group_id,))
        return conn.execute("DELETE FROM chat_groups WHERE id = ?", (group_id,)).rowcount > 0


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
