"""User-added OpenAI-compatible API providers (name, address, chosen models).

Rows live in SQLite; each provider's API key lives in ``.env`` like every other key.
"""

from __future__ import annotations

import json
import uuid
from dataclasses import dataclass
from typing import Any

import db
import settings

MAX_PROVIDERS = 30


@dataclass(frozen=True)
class Provider:
    id: str
    name: str
    base_url: str
    models: tuple[str, ...]

    @property
    def key_env(self) -> str:
        return settings.provider_key_env(self.id)


def list_all() -> list[Provider]:
    with db.connect() as conn:
        rows = conn.execute("SELECT * FROM providers ORDER BY position").fetchall()
    return [
        Provider(r["id"], r["name"], r["base_url"], tuple(json.loads(r["models"]))) for r in rows
    ]


def get(provider_id: str) -> Provider | None:
    return next((p for p in list_all() if p.id == provider_id), None)


def prepare(items: list[dict[str, Any]]) -> tuple[list[Provider], dict[str, str | bool | None]]:
    """Validate the full new list without writing. Returns (providers, key updates for .env)."""
    if len(items) > MAX_PROVIDERS:
        raise settings.SettingsError(f"API는 최대 {MAX_PROVIDERS}개까지 추가할 수 있습니다")
    saved = {p.id: p for p in list_all()}
    existing = set(saved)
    out: list[Provider] = []
    keys: dict[str, str | bool | None] = {}
    for item in items:
        name = str(item.get("name") or "").strip()[:60]
        if not name:
            raise settings.SettingsError("추가한 API의 이름을 입력하세요")
        base = settings.normalize_base_url(str(item.get("base_url") or ""), label=name)
        models = tuple(dict.fromkeys(m.strip() for m in item.get("models") or [] if m.strip()))
        if not models:
            raise settings.SettingsError(f"{name}: 사용할 모델을 1개 이상 추가하세요")
        pid = item.get("id")
        if pid is None:
            pid = uuid.uuid4().hex[:8]
        elif pid not in existing or pid in {p.id for p in out}:
            raise settings.SettingsError(f"{name}: 알 수 없는 API 항목입니다")
        provider = Provider(pid, name, base, models)
        out.append(provider)
        if item.get("clear_key"):
            keys[provider.key_env] = None
        elif item.get("api_key"):
            keys[provider.key_env] = str(item["api_key"])
        elif (
            pid in saved
            and settings.get(provider.key_env)
            and not settings.same_address(saved[pid].base_url, base)
        ):  # never send a saved key to a different address
            raise settings.SettingsError(f"{name}: 주소를 바꿨습니다. API 키를 다시 입력하세요")
    for gone in existing - {p.id for p in out}:
        keys[settings.provider_key_env(gone)] = None
    return out, keys


def save(items: list[Provider]) -> None:
    with db.connect() as conn:
        conn.execute("DELETE FROM providers")
        conn.executemany(
            "INSERT INTO providers (id, name, base_url, models, position) VALUES (?, ?, ?, ?, ?)",
            [
                (p.id, p.name, p.base_url, json.dumps(p.models, ensure_ascii=False), i)
                for i, p in enumerate(items)
            ],
        )


def snapshot() -> list[dict[str, Any]]:
    return [
        {
            "id": p.id,
            "name": p.name,
            "base_url": p.base_url,
            "models": list(p.models),
            "configured": bool(settings.get(p.key_env)),
            "masked": settings.mask(settings.get(p.key_env)),
        }
        for p in list_all()
    ]
