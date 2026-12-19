"""Runtime settings persisted to the project's ``.env`` (API keys, local LLM options).

Values are written to ``.env`` (so the old "edit the file by hand" workflow keeps working) and to
``os.environ`` (so changes apply without a restart). Secrets are never returned in full.
"""

from __future__ import annotations

import os
import re
import tempfile
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

ENV_PATH = Path(__file__).resolve().parent.parent / ".env"

DEFAULT_LOCAL_BASE_URL = "http://localhost:11434/v1"  # Ollama's OpenAI-compatible endpoint

# name -> (label, group). Secret values are masked when reported back to the UI.
SECRETS: dict[str, tuple[str, str]] = {
    "OPENAI_API_KEY": ("OpenAI API Key", "models"),
    "EXAONE_API_KEY": ("EXAONE API Key", "models"),
    "LOCAL_API_KEY": ("로컬 서버 API Key (선택)", "local"),
    "NAVER_CLIENT_ID": ("Naver Client ID", "search"),
    "NAVER_CLIENT_SECRET": ("Naver Client Secret", "search"),
    "BRAVE_SEARCH_API_KEY": ("Brave Search API Key", "search"),
}
ALLOWED = (*SECRETS, "LOCAL_BASE_URL")
# Manual switches replaced by automatic detection; removed from .env on the next save.
OBSOLETE = ("LOCAL_TOOLS", "LOCAL_REASONING", "LOCAL_VISION")
_PROVIDER_KEY = re.compile(r"PROVIDER_[0-9A-F]{8}_API_KEY")


def provider_key_env(provider_id: str) -> str:
    return f"PROVIDER_{provider_id.upper()}_API_KEY"


_SAFE_VALUE = re.compile(r"[^\s#'\"\\$]+")
_LINE_KEY = re.compile(r"^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=")


class SettingsError(ValueError):
    pass


def mask(value: str) -> str:
    if not value:
        return ""
    if len(value) <= 8:
        return "•" * len(value)
    return f"{value[:3]}…{value[-4:]}"


def _format_value(value: str) -> str:
    if _SAFE_VALUE.fullmatch(value):
        return value
    if "'" not in value and "\\" not in value:
        return f"'{value}'"  # single quotes: no escapes, no ${VAR} interpolation
    escaped = value.replace("\\", "\\\\").replace('"', '\\"')
    return f'"{escaped}"'


def _write_env(updates: dict[str, str | None]) -> None:
    """Apply ``updates`` (None = delete) to ENV_PATH, keeping every other line untouched."""
    try:
        lines = ENV_PATH.read_text(encoding="utf-8").splitlines()
    except FileNotFoundError:
        lines = []
    pending = dict(updates)
    out: list[str] = []
    for line in lines:
        m = _LINE_KEY.match(line)
        key = m.group(1) if m else None
        if key is not None and key in updates:
            # Later duplicates are dropped: dotenv would let them override the new value.
            value = pending.pop(key, None)
            if value is not None:
                out.append(f"{key}={_format_value(value)}")
            continue
        out.append(line)
    for key, value in pending.items():
        if value is not None:
            out.append(f"{key}={_format_value(value)}")
    text = "\n".join(out) + "\n" if out else ""
    ENV_PATH.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=ENV_PATH.parent, prefix=".env.", suffix=".tmp")
    try:
        with os.fdopen(fd, "w", encoding="utf-8", newline="\n") as fh:
            fh.write(text)
        if ENV_PATH.exists():
            os.chmod(tmp, ENV_PATH.stat().st_mode & 0o777)
        else:
            os.chmod(tmp, 0o600)
        os.replace(tmp, ENV_PATH)
    except BaseException:
        Path(tmp).unlink(missing_ok=True)
        raise


def normalize_base_url(raw: str, label: str = "로컬 서버") -> str:
    """Trim, require http(s), and add the usual ``/v1`` when only a host was typed."""
    url = raw.strip().rstrip("/").removesuffix("/chat/completions")
    parsed = urlparse(url)
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        raise SettingsError(f"{label}: 주소는 http:// 또는 https:// 로 시작해야 합니다")
    return url if parsed.path else f"{url}/v1"


def same_address(a: str, b: str) -> bool:
    """Whether a key saved for address ``a`` may be sent to ``b``."""
    try:
        return normalize_base_url(a) == normalize_base_url(b)
    except SettingsError:
        return a == b


def _validate(name: str, value: str) -> str:
    if name not in ALLOWED and not _PROVIDER_KEY.fullmatch(name):
        raise SettingsError(f"unknown setting: {name}")
    if "\n" in value or "\r" in value or "\x00" in value:
        raise SettingsError(f"{name}: 줄바꿈이 포함될 수 없습니다")
    value = value.strip()
    if len(value) > 2000:
        raise SettingsError(f"{name}: 값이 너무 깁니다")
    if name == "LOCAL_BASE_URL" and value:
        return normalize_base_url(value)
    return value


def update(values: dict[str, str | bool | None]) -> None:
    """Persist ``values``. ``None``/empty string clears a setting. Unknown names are rejected."""
    clean: dict[str, str | None] = {}
    for name, raw in values.items():
        text = ("1" if raw else "0") if isinstance(raw, bool) else ("" if raw is None else raw)
        clean[name] = _validate(name, text) or None
    if not clean:
        return
    if "LOCAL_BASE_URL" in clean and "LOCAL_API_KEY" not in clean and get("LOCAL_API_KEY"):
        new_base = clean["LOCAL_BASE_URL"] or DEFAULT_LOCAL_BASE_URL
        if not same_address(local_base_url(), new_base):
            raise SettingsError(
                "로컬 서버 주소를 바꿨습니다. API 키를 다시 입력하거나 저장된 키를 삭제하세요"
            )
    for name in OBSOLETE:
        clean[name] = None
    _write_env(clean)
    for name, value in clean.items():
        if value is None:
            os.environ.pop(name, None)
        else:
            os.environ[name] = value


def get(name: str) -> str:
    return os.environ.get(name, "")


def local_base_url() -> str:
    return os.environ.get("LOCAL_BASE_URL", "").strip().rstrip("/") or DEFAULT_LOCAL_BASE_URL


def snapshot() -> dict[str, Any]:
    """Settings for the UI. Secrets appear only as ``configured`` + masked preview."""
    return {
        "secrets": [
            {
                "name": name,
                "label": label,
                "group": group,
                "configured": bool(os.environ.get(name)),
                "masked": mask(os.environ.get(name, "")),
            }
            for name, (label, group) in SECRETS.items()
        ],
        "local": {
            "base_url": local_base_url(),
            "default_base_url": DEFAULT_LOCAL_BASE_URL,
        },
    }
