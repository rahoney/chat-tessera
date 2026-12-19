"""What a model on an OpenAI-compatible server supports, so the user never has to know.

1. Ask the server when it can tell us (Ollama's ``/api/show``).
2. Otherwise send the optional feature and, if the server rejects the request because of it,
   drop that feature and remember the answer for this process.
"""

from __future__ import annotations

from dataclasses import dataclass

import httpx

FEATURES = ("usage", "tools", "reasoning", "vision")
LABELS = {
    "usage": "토큰 사용량 보고",
    "tools": "도구 호출",
    "reasoning": "effort 설정",
    "vision": "이미지 입력",
}
# Order matters: the most specific words come first.
_KEYWORDS: tuple[tuple[str, tuple[str, ...]], ...] = (
    ("usage", ("stream_options", "include_usage")),
    ("reasoning", ("reasoning", "think", "effort")),
    ("tools", ("tool", "function call")),
    ("vision", ("image", "vision", "multimodal", "multi-modal")),
)

Key = tuple[str, str]  # (base_url, model)


@dataclass(frozen=True)
class Caps:
    """True/False when the server told us, None when unknown (try it and see)."""

    tools: bool | None = None
    reasoning: bool | None = None
    vision: bool | None = None
    chat: bool | None = None


_known: dict[Key, Caps] = {}
_rejected: dict[Key, set[str]] = {}


def reset() -> None:
    _known.clear()
    _rejected.clear()


async def detect(base_url: str, model: str, api_key: str = "", timeout: float = 2.5) -> Caps:
    """Ollama reports capabilities per model; other servers give ``Caps()`` (all unknown)."""
    key = (base_url, model)
    if key in _known:
        return _known[key]
    headers = {"Authorization": f"Bearer {api_key}"} if api_key else {}
    try:
        async with httpx.AsyncClient(timeout=timeout) as http:
            res = await http.post(
                f"{base_url.removesuffix('/v1')}/api/show", json={"model": model}, headers=headers
            )
        found = res.json().get("capabilities") if res.status_code == 200 else None
    except (httpx.HTTPError, ValueError, AttributeError):
        return Caps()
    if not isinstance(found, list):
        return Caps()
    caps = Caps(
        tools="tools" in found,
        reasoning="thinking" in found,
        vision="vision" in found,
        chat="completion" in found,
    )
    _known[key] = caps
    return caps


def usable(base_url: str, model: str, caps: Caps) -> set[str]:
    """Features worth sending: everything not known to be unsupported."""
    out = {f for f in FEATURES if getattr(caps, f, None) is not False}
    return out - _rejected.get((base_url, model), set())


def blamed_feature(error: str, active: set[str]) -> str | None:
    """Which optional feature in the request a 4xx message complains about, if any."""
    text = error.lower()
    for feature, words in _KEYWORDS:
        if feature in active and any(w in text for w in words):
            return feature
    return None


def reject(base_url: str, model: str, feature: str) -> None:
    _rejected.setdefault((base_url, model), set()).add(feature)
